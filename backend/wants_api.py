from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Deck, Printing, WantEntry, WantList
from backend.services import want_text, wants
from backend.services.imports import write_lock
from backend.services.scryfall import scryfall, store

router = APIRouter(prefix="/api/wants", tags=["Wants"])
DB = Annotated[Session, Depends(get_db)]


class CreateList(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    notes: str = Field("", max_length=5000)


class EditList(CreateList):
    revision: int = Field(ge=1)


class Quantity(BaseModel):
    revision: int = Field(ge=1)
    quantity: int = Field(ge=1, le=1000, strict=True)


class AddEntry(Quantity):
    printing_id: str
    finish: Literal["nonfoil", "foil", "etched"] = "nonfoil"


class TextPreview(BaseModel):
    text: str = Field(min_length=1, max_length=200000)


class TextEntry(BaseModel):
    printing_id: str
    quantity: int = Field(ge=1, le=1000, strict=True)
    finish: Literal["nonfoil", "foil", "etched"] = "nonfoil"


class TextConfirm(BaseModel):
    revision: int = Field(ge=1)
    entries: list[TextEntry] = Field(min_length=1, max_length=500)


@router.get("/{id}/text")
def export_text(id: str, db: DB):
    return {"text": want_text.export(db, wants.require_list(db, id))}


@router.post("/{id}/text/preview")
async def preview_text(id: str, request: TextPreview, db: DB):
    async with write_lock:
        wants.require_list(db, id)
        return await want_text.preview(db, request.text)


@router.post("/{id}/text/confirm")
async def confirm_text(id: str, request: TextConfirm, db: DB):
    async with write_lock:
        want = wants.require_list(db, id, request.revision)
        return want_text.confirm(db, want, request.entries)


@router.get("")
def library(db: DB, source: Literal["all", "manual", "automatic"] = "all"):
    query = (
        select(WantList)
        .outerjoin(Deck, Deck.id == WantList.source_deck_id)
        .where((WantList.source_deck_id.is_(None)) | (Deck.archived.is_(False)))
    )
    if source == "manual":
        query = query.where(WantList.source_deck_id.is_(None))
    elif source == "automatic":
        query = query.where(WantList.source_deck_id.is_not(None))
    return {
        "items": [
            wants.view(db, want)
            for want in db.scalars(query.order_by(WantList.updated_at.desc(), WantList.id))
        ]
    }


@router.post("")
async def create(request: CreateList, db: DB):
    if not request.name.strip():
        raise HTTPException(422, "Indica un nombre para la lista.")
    async with write_lock:
        want = WantList(id=str(uuid4()), name=request.name.strip(), notes=request.notes)
        db.add(want)
        db.commit()
        return wants.view(db, want)


@router.get("/{id}")
def detail(id: str, db: DB):
    return wants.view(db, wants.require_list(db, id))


@router.put("/{id}")
async def edit(id: str, request: EditList, db: DB):
    async with write_lock:
        want = wants.require_list(db, id, request.revision, editable=True)
        if not request.name.strip():
            raise HTTPException(422, "Indica un nombre para la lista.")
        want.name, want.notes = request.name.strip(), request.notes
        wants.changed(want)
        db.commit()
        return wants.view(db, want)


@router.delete("/{id}")
async def remove(id: str, db: DB, revision: int = Query(ge=1)):
    async with write_lock:
        db.delete(wants.require_list(db, id, revision, editable=True))
        db.commit()
        return {"deleted": True}


@router.post("/{id}/entries")
async def add_entry(id: str, request: AddEntry, db: DB):
    async with write_lock:
        want = wants.require_list(db, id, request.revision)
        printing = db.get(Printing, request.printing_id)
        if not printing:
            raise HTTPException(404, "Selecciona una impresión del catálogo.")
        if request.finish not in printing.data.get("finishes", ["nonfoil", "foil"]):
            raise HTTPException(422, "Esa impresión no tiene el acabado seleccionado.")
        if "games" in printing.data and "paper" not in printing.data["games"]:
            raise HTTPException(422, "Elige una impresión física.")
        row = db.scalar(
            select(WantEntry).where(
                WantEntry.list_id == id,
                WantEntry.printing_id == printing.id,
                WantEntry.finish == request.finish,
            )
        )
        if row:
            if row.quantity + request.quantity > 1000:
                raise HTTPException(422, "El máximo es de 1000 copias por impresión y acabado.")
            row.quantity += request.quantity
        else:
            db.add(
                WantEntry(
                    id=str(uuid4()),
                    list_id=id,
                    card_id=printing.card_id,
                    printing_id=printing.id,
                    finish=request.finish,
                    quantity=request.quantity,
                )
            )
        wants.changed(want)
        db.commit()
        return wants.view(db, want)


@router.put("/{id}/entries/{entry_id}")
async def quantity(id: str, entry_id: str, request: Quantity, db: DB):
    async with write_lock:
        want = wants.require_list(db, id, request.revision)
        entry = db.get(WantEntry, entry_id)
        if not entry or entry.list_id != id:
            raise HTTPException(404, "Entrada no encontrada en esta lista.")
        entry.quantity = request.quantity
        wants.changed(want)
        db.commit()
        return wants.view(db, want)


@router.delete("/{id}/entries/{entry_id}")
async def remove_entry(id: str, entry_id: str, db: DB, revision: int = Query(ge=1)):
    async with write_lock:
        want = wants.require_list(db, id, revision)
        entry = db.get(WantEntry, entry_id)
        if not entry or entry.list_id != id:
            raise HTTPException(404, "Entrada no encontrada en esta lista.")
        db.delete(entry)
        wants.changed(want)
        db.commit()
        return wants.view(db, want)


@router.post("/{id}/duplicate")
async def duplicate(id: str, db: DB, revision: int = Query(ge=1)):
    async with write_lock:
        original = wants.require_list(db, id, revision)
        value = wants.view(db, original)
        # A computed shortage and a manual extra may share printing and finish.
        merged = {}
        for row in value["items"]:
            key = (row["printing_id"], row["finish"])
            if key in merged:
                merged[key]["quantity"] += row["quantity"]
            else:
                merged[key] = dict(row)
        value["items"] = list(merged.values())
        if any(e["quantity"] > 1000 or not e["printing_id"] for e in value["items"]):
            raise HTTPException(
                422, "Revisa las cantidades e impresiones antes de copiar esta lista."
            )
        want = WantList(
            id=str(uuid4()), name=(value["name"] + " · copia")[:120], notes=original.notes
        )
        db.add(want)
        db.flush()
        for e in value["items"]:
            db.add(
                WantEntry(
                    id=str(uuid4()),
                    list_id=want.id,
                    **{k: e[k] for k in ("card_id", "printing_id", "finish", "quantity")},
                )
            )
        db.commit()
        return wants.view(db, want)


@router.post("/{id}/refresh")
async def refresh(id: str, db: DB, revision: int = Query(ge=1)):
    async with write_lock:
        want = wants.require_list(db, id, revision)
        value = wants.view(db, want)
        ids = list(dict.fromkeys(e["printing_id"] for e in value["items"] if e["printing_id"]))
        updated, warning = 0, None
        for start in range(0, len(ids), 75):
            batch = ids[start : start + 75]
            try:
                payload = await scryfall.request(
                    "/cards/collection", identifiers=[{"id": p} for p in batch]
                )
                returned = {c["id"]: c for c in payload.get("data", []) if c["id"] in batch}
                for data in returned.values():
                    store(db, data)
                    updated += 1
                db.commit()
                if len(returned) < len(batch):
                    warning = (
                        "Algunas impresiones no se actualizaron; conservan su precio anterior."
                    )
            except ValueError as exc:
                db.rollback()
                warning = str(exc)
                break
        wants.sync_deck_wants(db)
        db.commit()
        return {"list": wants.view(db, want), "updated": updated, "warning": warning}
