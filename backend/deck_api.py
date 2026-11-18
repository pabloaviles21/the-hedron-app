from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.deck_schemas import (
    AllocationSave,
    DeckAction,
    DeckCreate,
    DeckSave,
    ListConfirm,
    ListPreview,
    SnapshotInput,
)
from backend.models import Deck, DeckAllocation, DeckEntry, DeckImport, DeckVersion, now
from backend.schemas import Filters
from backend.services import deck_catalog, deck_imports, decks
from backend.services.deck_rules import FORMATS
from backend.services.imports import write_lock

router = APIRouter(prefix="/api/decks", tags=["Mis mazos"])
DB = Annotated[Session, Depends(get_db)]


@router.get("/formats")
def formats():
    return [{"id": id, **rules} for id, rules in FORMATS.items()]


@router.get("")
def library(
    db: DB,
    format: str = "",
    status: str = "",
    archived: bool = False,
    sort: Literal["recent", "name"] = "recent",
):
    query = select(Deck).where(Deck.archived == archived)
    if format:
        query = query.where(Deck.format == format)
    query = (
        query.order_by(Deck.name, Deck.id)
        if sort == "name"
        else query.order_by(Deck.updated_at.desc(), Deck.id)
    )
    items = []
    for deck in db.scalars(query):
        value = decks.view(db, deck)
        if not status or value["status"] == status:
            items.append(
                {
                    k: v
                    for k, v in value.items()
                    if k not in ("entries", "allocations", "analysis", "description", "settings")
                }
            )
    return {"items": items, "total": len(items)}


@router.post("")
async def create(request: DeckCreate, db: DB):
    async with write_lock:
        deck = decks.create(db, request)
        db.commit()
        return decks.view(db, deck)


@router.post("/imports/preview")
async def import_preview(request: ListPreview, db: DB):
    async with write_lock:
        return await deck_imports.preview(db, request.text, request.resolutions)


@router.post("/imports/confirm")
async def import_confirm(request: ListConfirm, db: DB):
    async with write_lock:
        preview = db.get(DeckImport, request.token)
        if not preview:
            raise HTTPException(404, "Previsualización no encontrada.")
        if preview.deck_id:
            return decks.view(db, decks.require_deck(db, preview.deck_id))
        if not preview.data["can_confirm"]:
            raise HTTPException(409, "Resuelve todas las líneas de la lista antes de confirmar.")
        deck = decks.create(db, request)
        for row in preview.data["entries"]:
            db.add(
                DeckEntry(
                    id=str(uuid4()),
                    deck_id=deck.id,
                    **{
                        k: row[k]
                        for k in ("card_id", "zone", "quantity", "printing_id", "category")
                    },
                )
            )
        preview.deck_id = deck.id
        from backend.services.wants import sync_deck_wants

        sync_deck_wants(db, [deck.id])
        db.commit()
        return decks.view(db, deck)


@router.get("/{id}")
def detail(id: str, db: DB):
    return decks.view(db, decks.require_deck(db, id))


@router.put("/{id}")
async def save(id: str, request: DeckSave, db: DB):
    async with write_lock:
        deck = decks.require_deck(db, id)
        decks.apply_save(db, deck, request)
        db.commit()
        return decks.view(db, deck)


@router.delete("/{id}")
async def remove(id: str, db: DB, revision: int = Query(ge=1)):
    async with write_lock:
        deck = decks.require_deck(db, id)
        decks.check_revision(deck, revision)
        db.execute(delete(DeckAllocation).where(DeckAllocation.deck_id == id))
        db.execute(delete(DeckEntry).where(DeckEntry.deck_id == id))
        db.execute(delete(DeckVersion).where(DeckVersion.deck_id == id))
        db.execute(delete(DeckImport).where(DeckImport.deck_id == id))
        db.delete(deck)
        db.commit()
        return {"deleted": True}


@router.post("/{id}/actions")
async def action(id: str, request: DeckAction, db: DB, revision: int = Query(ge=1)):
    async with write_lock:
        deck = decks.require_deck(db, id)
        decks.check_revision(deck, revision)
        if request.action == "duplicate":
            duplicate = decks.create(
                db,
                DeckCreate(
                    name=(deck.name + " · copia")[:120],
                    format=deck.format,
                    description=deck.description,
                ),
            )
            duplicate.cover_id = deck.cover_id
            duplicate.settings = dict(deck.settings)
            for e in db.scalars(
                select(DeckEntry).where(DeckEntry.deck_id == id, DeckEntry.quantity > 0)
            ):
                db.add(
                    DeckEntry(
                        id=str(uuid4()),
                        deck_id=duplicate.id,
                        card_id=e.card_id,
                        zone=e.zone,
                        quantity=e.quantity,
                        printing_id=e.printing_id,
                        category=e.category,
                        replacement_card_id=e.replacement_card_id,
                    )
                )
            from backend.services.wants import sync_deck_wants

            sync_deck_wants(db, [duplicate.id])
            db.commit()
            return decks.view(db, duplicate)
        deck.archived = request.action == "archive"
        if deck.archived:
            db.execute(delete(DeckAllocation).where(DeckAllocation.deck_id == id))
            deck.status = "building" if deck.status == "assembled" else deck.status
        deck.updated_at = now()
        deck.revision += 1
        from backend.services.wants import sync_deck_wants

        sync_deck_wants(db, [deck.id])
        db.commit()
        return decks.view(db, deck)


@router.get("/{id}/catalog")
async def catalog(
    id: str,
    db: DB,
    filters: Annotated[Filters, Query()],
    source: Literal["collection", "catalog"] = "collection",
    online: bool = False,
    legal: bool = False,
    compatible: bool = False,
    available: bool = False,
    not_included: bool = False,
    zone: Literal["commander", "main", "side", "maybe"] = "main",
    guided: bool = True,
):
    deck = decks.require_deck(db, id)
    if source == "catalog" and online:
        async with write_lock:
            return await deck_catalog.search(
                db,
                deck,
                filters,
                source,
                online,
                legal,
                compatible,
                available,
                not_included,
                zone,
                guided,
            )
    return await deck_catalog.search(
        db, deck, filters, source, online, legal, compatible, available, not_included, zone, guided
    )


@router.get("/{id}/analysis")
def analysis(id: str, db: DB, include_lands: bool = False):
    data = decks.view(db, decks.require_deck(db, id), include_lands)
    return {"analysis": data["analysis"], "validation": data["validation"]}


@router.get("/{id}/inventory")
def inventory(id: str, db: DB):
    return decks.physical_options(db, decks.require_deck(db, id))


@router.post("/{id}/allocations")
async def allocations(id: str, request: AllocationSave, db: DB):
    async with write_lock:
        deck = decks.require_deck(db, id)
        decks.save_allocations(db, deck, request)
        db.commit()
        return decks.view(db, deck)


@router.get("/{id}/versions")
def versions(id: str, db: DB):
    decks.require_deck(db, id)
    return [
        {"id": v.id, "name": v.name, "date": v.created_at}
        for v in db.scalars(
            select(DeckVersion)
            .where(DeckVersion.deck_id == id)
            .order_by(DeckVersion.created_at.desc())
        )
    ]


@router.post("/{id}/versions")
async def version(id: str, request: SnapshotInput, db: DB):
    async with write_lock:
        deck = decks.require_deck(db, id)
        decks.check_revision(deck, request.revision)
        value = decks.snapshot(db, deck, request.name)
        db.commit()
        return {"id": value.id, "name": value.name}


@router.post("/{id}/versions/{version_id}/restore")
async def restore(id: str, version_id: str, request: SnapshotInput, db: DB):
    async with write_lock:
        deck = decks.require_deck(db, id)
        value = db.get(DeckVersion, version_id)
        if not value or value.deck_id != id:
            raise HTTPException(404, "Versión no encontrada.")
        decks.apply_save(db, deck, DeckSave(**value.data, revision=request.revision))
        db.commit()
        return decks.view(db, deck)


@router.get("/{id}/export", response_class=PlainTextResponse)
def export(id: str, db: DB, style: Literal["generic", "arena"] = "generic"):
    return PlainTextResponse(
        decks.export_text(db, decks.require_deck(db, id), style == "arena"),
        headers={"Content-Disposition": f'attachment; filename="deck-{id}.txt"'},
    )
