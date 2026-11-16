"""Explicit physical additions from the collection, independent of deck lists."""

import hashlib
import json
import sqlite3
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from backend.database import DATA, DB, get_db
from backend.models import CatalogQuery, CollectionItem, Import, Printing, now
from backend.services.imports import write_lock
from backend.services.inventory_details import removal_context
from backend.services.scryfall import scryfall, store
from backend.services.search import image

router = APIRouter(prefix="/api/inventory", tags=["Inventario físico"])
DBSession = Annotated[Session, Depends(get_db)]


class Addition(BaseModel):
    id: UUID
    printing_id: str = Field(min_length=1, max_length=100)
    quantity: int = Field(ge=1, le=1000, strict=True)
    language: str = Field("en", pattern="^[a-z]{2,3}$")
    condition: str = Field("near_mint", min_length=1, max_length=64)
    finish: Literal["nonfoil", "foil", "etched"] = "nonfoil"
    folder: str = Field("Sin carpeta", max_length=150)


class Removal(BaseModel):
    id: UUID
    card_id: str = Field(min_length=1, max_length=150)
    scope: Literal["copy", "card"]
    item_id: int | None = Field(None, ge=1, strict=True)
    quantity: int | None = Field(None, ge=1, le=1000000, strict=True)
    expected_stock: str = Field(pattern="^[0-9a-f]{64}$")
    allow_conflicts: bool = False

    @model_validator(mode="after")
    def scope_fields(self):
        if self.scope == "copy" and (self.item_id is None or self.quantity is None):
            raise ValueError("Indica el registro físico y la cantidad que quieres retirar.")
        if self.scope == "card" and (self.item_id is not None or self.quantity is not None):
            raise ValueError("La retirada completa incluye todas las copias de la carta.")
        return self


@router.post("/removals")
async def remove(request: Removal, db: DBSession):
    async with write_lock:
        token, payload = str(request.id), request.model_dump(mode="json")
        existing = db.get(Import, token)
        if existing:
            if existing.mode != "removal" or existing.data.get("removal") != payload:
                raise HTTPException(409, "Esta operación ya existe con otros datos.")
            return existing.data["result"]
        items, fingerprint, reservations = removal_context(db, request.card_id)
        if fingerprint != request.expected_stock:
            raise HTTPException(
                409, "El inventario cambió. Recarga la ficha antes de retirar copias."
            )
        targets = (
            items if request.scope == "card" else [i for i in items if i.id == request.item_id]
        )
        if not targets:
            raise HTTPException(404, "No quedan copias coincidentes de esta carta en tu colección.")
        affected = {}
        for item in targets:
            amount = item.quantity if request.scope == "card" else request.quantity
            if amount > item.quantity:
                raise HTTPException(
                    422, "No puedes retirar más copias de las que posees en ese registro."
                )
            if item.quantity - amount < sum(r["quantity"] for r in reservations.get(item.id, [])):
                affected.update({r["id"]: r["name"] for r in reservations[item.id]})
        if affected and not request.allow_conflicts:
            raise HTTPException(
                409,
                "La retirada dejaría reservas en conflicto. Revisa los mazos afectados y confirma expresamente para continuar.",
            )
        backup_dir = DATA / "backups"
        backup_dir.mkdir(exist_ok=True)
        with sqlite3.connect(DB) as source, sqlite3.connect(backup_dir / (token + ".db")) as backup:
            source.backup(backup)
        changes = []
        for item in targets:
            amount = item.quantity if request.scope == "card" else request.quantity
            manual_removed = min(item.manual_quantity, amount)
            item.quantity -= amount
            item.manual_quantity -= manual_removed
            changes.append(
                {"item_id": item.id, "removed": amount, "manual_removed": manual_removed}
            )
        result = {
            "card_id": request.card_id,
            "removed": sum(c["removed"] for c in changes),
            "remaining": sum(i.quantity for i in items),
            "items": changes,
            "affected_decks": [{"id": id, "name": name} for id, name in sorted(affected.items())],
        }
        printing = db.get(Printing, targets[0].printing_id)
        summary = {
            "recognized_rows": 0,
            "recognized_copies": 0,
            "new_copies": 0,
            "removed_copies": result["removed"],
            "modified_quantities": len(targets),
            "errors": [],
            "unresolved": [],
            "excluded": [],
            "columns": [],
            "mapping": {},
            "folders": sorted({i.folder for i in targets}),
        }
        db.add(
            Import(
                id=token,
                filename="Retirada manual · " + printing.data["name"],
                mode="removal",
                status="confirmed",
                data={"summary": summary, "removal": payload, "result": result},
            )
        )
        from backend.services.wants import sync_deck_wants

        sync_deck_wants(db)
        db.commit()
        return result


@router.get("/catalog")
async def catalog(
    db: DBSession,
    q: str = Query("", max_length=200),
    online: bool = False,
    page: int = Query(1, ge=1),
    unique: Literal["prints", "cards"] = "prints",
    card_id: str = Query("", max_length=150, pattern="^[a-zA-Z0-9:-]*$"),
):
    query = (
        select(Printing)
        .where(
            or_(
                func.json_extract(Printing.data, "$.games").is_(None),
                func.instr(func.json_extract(Printing.data, "$.games"), '"paper"') > 0,
            ),
            or_(
                Printing.data["name"].as_string().icontains(q, autoescape=True),
                Printing.data["printed_name"].as_string().icontains(q, autoescape=True),
                Printing.data["flavor_name"].as_string().icontains(q, autoescape=True),
            ),
        )
        .order_by(
            Printing.data["name"].as_string(),
            Printing.set_code,
            Printing.collector_number,
            Printing.id,
        )
    )
    if card_id:
        query = query.where(Printing.card_id == card_id)
    if unique == "cards":
        matching = query.order_by(None).subquery()
        query = (
            select(Printing)
            .where(Printing.id.in_(select(func.min(matching.c.id)).group_by(matching.c.card_id)))
            .order_by(Printing.data["name"].as_string(), Printing.id)
        )
    warning, remote, more = None, False, False
    if online and (len(q.strip()) >= 2 or card_id):
        # Only the explicitly entered query is sent; no inventory attributes.
        term = ("oracleid:" + card_id) if card_id else q.strip()
        params = {"q": term + " game:paper", "unique": unique, "page": page, "order": "name"}
        key = hashlib.sha256(
            ("physical-add:" + json.dumps(params, sort_keys=True)).encode()
        ).hexdigest()
        async with write_lock:
            cached = db.get(CatalogQuery, key)
            if (
                not cached
                or (
                    datetime.now(timezone.utc) - datetime.fromisoformat(cached.updated_at)
                ).total_seconds()
                > 86400
            ):
                try:
                    payload = await scryfall.request("/cards/search", params)
                    ids = [store(db, card).id for card in payload.get("data", [])]
                    value = {"ids": ids, "has_more": payload.get("has_more", False)}
                    if cached:
                        cached.data, cached.updated_at = value, now()
                    else:
                        cached = CatalogQuery(key=key, data=value)
                        db.add(cached)
                    db.commit()
                except ValueError as exc:
                    db.rollback()
                    warning = str(exc)
            if cached:
                query = (
                    select(Printing)
                    .where(Printing.id.in_(cached.data["ids"]))
                    .order_by(Printing.data["name"].as_string(), Printing.set_code, Printing.id)
                )
                remote, more = True, cached.data["has_more"]
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = list(db.scalars(query.limit(175) if remote else query.offset((page - 1) * 36).limit(36)))
    return {
        "items": [
            {
                "id": p.id,
                "card_id": p.card_id,
                "name": p.data.get("printed_name") or p.data["name"],
                "set_name": p.data.get("set_name", p.set_code),
                "set_code": p.set_code,
                "number": p.collector_number,
                "image": image(p.data),
                "language": p.data.get("lang", "en"),
                "finishes": p.data.get("finishes", ["nonfoil", "foil"]),
                "prices": p.data.get("prices", {}),
                "price_updated_at": p.updated_at,
            }
            for p in rows
        ],
        "page": page,
        "total": total,
        "has_more": more if remote else page * 36 < total,
        "warning": warning,
    }


@router.post("/additions")
async def add(request: Addition, db: DBSession):
    async with write_lock:
        token = str(request.id)
        existing = db.get(Import, token)
        payload = request.model_dump(mode="json")
        if existing:
            if existing.mode != "manual" or existing.data.get("addition") != payload:
                raise HTTPException(
                    409, "Esta operación ya existe con otros datos. Inicia una nueva alta."
                )
            return existing.data["result"]
        printing = db.get(Printing, request.printing_id)
        if not printing:
            raise HTTPException(
                404, "Selecciona una impresión del catálogo antes de añadir copias."
            )
        if request.finish not in printing.data.get("finishes", ["nonfoil", "foil"]):
            raise HTTPException(422, "Esa impresión no existe con el acabado seleccionado.")
        if "games" in printing.data and "paper" not in printing.data["games"]:
            raise HTTPException(
                422, "Esa impresión solo existe en digital; elige una impresión física."
            )
        condition, folder = request.condition.strip(), request.folder.strip() or "Sin carpeta"
        if not condition:
            raise HTTPException(422, "Indica el estado de las copias.")
        backup_dir = DATA / "backups"
        backup_dir.mkdir(exist_ok=True)
        with sqlite3.connect(DB) as source, sqlite3.connect(backup_dir / (token + ".db")) as target:
            source.backup(target)
        attributes = dict(
            printing_id=printing.id,
            language=request.language,
            condition=condition,
            finish=request.finish,
            folder=folder,
        )
        item = db.scalar(select(CollectionItem).filter_by(**attributes))
        if item:
            item.quantity += request.quantity
            item.manual_quantity += request.quantity
        else:
            item = CollectionItem(
                **attributes,
                quantity=request.quantity,
                manual_quantity=request.quantity,
                extra={"source": "manual"},
            )
            db.add(item)
        db.flush()
        result = {
            "item_id": item.id,
            "card_id": printing.card_id,
            "added": request.quantity,
            "quantity": item.quantity,
        }
        summary = {
            "recognized_rows": 1,
            "recognized_copies": request.quantity,
            "new_copies": request.quantity,
            "removed_copies": 0,
            "modified_quantities": 1,
            "errors": [],
            "unresolved": [],
            "excluded": [],
            "columns": [],
            "mapping": {},
            "folders": [folder],
        }
        db.add(
            Import(
                id=token,
                filename="Alta manual · " + printing.data["name"],
                mode="manual",
                status="confirmed",
                data={"summary": summary, "addition": payload, "result": result},
            )
        )
        from backend.services.wants import sync_deck_wants

        sync_deck_wants(db)
        db.commit()
        return result
