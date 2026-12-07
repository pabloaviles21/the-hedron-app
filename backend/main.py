import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session as DBSession

from backend.database import DATA, get_db
from backend.deck_api import router as deck_router
from backend.inventory_api import router as inventory_router
from backend.models import (
    Card,
    CardPreference,
    Deck,
    DeckAllocation,
    DeckEntry,
    Favorite,
    Import,
    Printing,
)
from backend.models import CollectionItem as Item
from backend.schemas import (
    CollectionResult,
    Confirm,
    FavoriteChange,
    Filters,
    Health,
    ImportConfirmation,
    ImportPreview,
    PreferredPrintingChange,
    RefreshResult,
    Stats,
    SyncStatus,
)
from backend.services import imports
from backend.services import runtime as runtime_service
from backend.services.preferences import active_preferences
from backend.services.price_refresh import price_refresh
from backend.services.search import collection, image
from backend.wants_api import router as wants_router


@asynccontextmanager
async def lifespan(app):
    # All schema changes are managed by Alembic, including first startup.
    from pathlib import Path

    from alembic import command
    from alembic.config import Config

    config = Config(str(Path(__file__).parent / "alembic.ini"))
    from backend.services.instance import single_instance

    with single_instance():
        command.upgrade(config, "head")
        from backend.database import Session as RuntimeSession
        from backend.services.wants import sync_deck_wants

        with RuntimeSession() as db:
            sync_deck_wants(db)
            db.commit()
        await price_refresh.start()
        try:
            yield
        finally:
            await price_refresh.close()


app = FastAPI(title="The Hedron", version="0.1.0", lifespan=lifespan)
app.include_router(inventory_router)
app.include_router(wants_router)
app.include_router(runtime_service.router)


@app.middleware("http")
async def reject_writes_while_stopping(request, call_next):
    if (
        runtime_service.runtime.stopping
        and request.method not in {"GET", "HEAD", "OPTIONS"}
        and request.url.path != "/api/runtime/shutdown"
    ):
        return JSONResponse(status_code=503, content={"detail": "The Hedron se está apagando."})
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)
DBDep = Annotated[DBSession, Depends(get_db)]
MAX_FAVORITES = 12


@app.get("/api/health", response_model=Health)
def health(db: DBDep):
    db.execute(select(1))
    last = db.scalar(
        select(Import.created_at)
        .where(Import.status == "confirmed")
        .order_by(Import.created_at.desc())
        .limit(1)
    )
    return {
        "status": "ok",
        "version": "0.1.0",
        "data_directory": str(DATA),
        "last_import": last,
    }


@app.get("/api/collection", response_model=CollectionResult)
def get_collection(db: DBDep, filters: Annotated[Filters, Query()]):
    return collection(db, filters)


@app.get("/api/collection/export")
def export_collection(db: DBDep):
    from backend.services.collection_export import export_csv

    return Response(
        export_csv(db),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="the-hedron-coleccion.csv"',
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/cards/{oracle_id}")
def detail(oracle_id: str, db: DBDep):
    card = db.get(Card, oracle_id)
    if not card:
        raise HTTPException(404, "Carta no encontrada.")
    from backend.services.inventory_details import removal_context

    _, inventory_fingerprint, reservations = removal_context(db, card.id)
    rows = db.execute(
        select(Item, Printing)
        .join(Printing, Printing.id == Item.printing_id)
        .where(Printing.card_id == oracle_id, Item.quantity > 0)
        .order_by(Printing.set_code, Printing.collector_number, Item.id)
    ).all()
    copies = []
    for item, printing in rows:
        price_key = {"nonfoil": "eur", "foil": "eur_foil"}.get(item.finish)
        price = printing.data.get("prices", {}).get(price_key) if price_key else None
        price = float(price) if price is not None else None
        copies.append(
            {
                **{
                    k: getattr(item, k)
                    for k in (
                        "id",
                        "quantity",
                        "language",
                        "condition",
                        "finish",
                        "folder",
                    )
                },
                "printing_id": printing.id,
                "set_code": printing.set_code,
                "set_name": printing.data.get("set_name"),
                "number": printing.collector_number,
                "rarity": printing.rarity,
                "image": image(printing.data),
                "faces": printing.data.get("card_faces", []),
                "unit_price": price,
                "value": round(price * item.quantity, 2) if price is not None else None,
                "updated_at": printing.updated_at,
                "reserved_quantity": sum(r["quantity"] for r in reservations.get(item.id, [])),
                "reserved_decks": reservations.get(item.id, []),
            }
        )
    return {
        **card.data,
        "id": card.id,
        "copies": copies,
        "inventory_fingerprint": inventory_fingerprint,
        "favorite": db.get(Favorite, card.id) is not None,
        "preferred_printing_id": active_preferences(db, [card.id]).get(card.id),
        "decks": [
            {
                "id": d.id,
                "name": d.name,
                "archived": d.archived,
                "zone": e.zone,
                "quantity": e.quantity,
                "assigned": assigned or 0,
            }
            for e, d, assigned in db.execute(
                select(DeckEntry, Deck, func.sum(DeckAllocation.quantity))
                .join(Deck, Deck.id == DeckEntry.deck_id)
                .outerjoin(DeckAllocation, DeckAllocation.entry_id == DeckEntry.id)
                .where(DeckEntry.card_id == card.id, DeckEntry.quantity > 0)
                .group_by(DeckEntry.id, Deck.id)
                .order_by(Deck.archived, Deck.name, DeckEntry.zone)
            )
        ],
    }


@app.post("/api/cards/{oracle_id}/preferred-printing")
async def preferred_printing(oracle_id: str, request: PreferredPrintingChange, db: DBDep):
    async with imports.write_lock:
        if not db.get(Card, oracle_id):
            raise HTTPException(404, "Carta no encontrada.")
        preference = db.get(CardPreference, oracle_id)
        if request.printing_id:
            owned = db.scalar(
                select(Printing.id)
                .join(Item, Item.printing_id == Printing.id)
                .where(
                    Printing.id == request.printing_id,
                    Printing.card_id == oracle_id,
                    Item.quantity > 0,
                )
                .limit(1)
            )
            if not owned:
                raise HTTPException(422, "Elige una impresión que poseas de esta carta.")
            if preference:
                preference.printing_id = owned
            else:
                db.add(CardPreference(card_id=oracle_id, printing_id=owned))
        elif preference:
            db.delete(preference)
        db.commit()
        return {"preferred_printing_id": request.printing_id}


@app.get("/api/favorites", response_model=CollectionResult)
def favorites(db: DBDep, page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=100)):
    return collection(db, Filters(favorites_only=True, page=page, page_size=page_size))


@app.post("/api/cards/{oracle_id}/favorite", response_model=FavoriteChange)
async def favorite(oracle_id: str, request: FavoriteChange, db: DBDep):
    async with imports.write_lock:
        if not db.get(Card, oracle_id):
            raise HTTPException(404, "Carta no encontrada.")
        current = db.get(Favorite, oracle_id)
        if request.favorite:
            owned = db.scalar(
                select(Item.id)
                .join(Printing, Item.printing_id == Printing.id)
                .where(Printing.card_id == oracle_id, Item.quantity > 0)
                .limit(1)
            )
            if not owned:
                raise HTTPException(404, "Esta carta no está en tu colección.")
            if not current:
                if db.scalar(select(func.count()).select_from(Favorite)) >= MAX_FAVORITES:
                    raise HTTPException(
                        409,
                        f"Puedes guardar hasta {MAX_FAVORITES} favoritas. Quita una estrella antes de añadir otra carta.",
                    )
                db.add(Favorite(card_id=oracle_id))
        elif current:
            db.delete(current)
        db.commit()
        return request


@app.get("/api/stats", response_model=Stats)
def stats(db: DBDep):
    from backend.services.search import unit_price

    price = unit_price()
    value, unpriced = db.execute(
        select(
            func.sum(Item.quantity * price),
            func.sum(case((price.is_(None), Item.quantity), else_=0)),
        ).join(Printing, Printing.id == Item.printing_id)
    ).one()
    return {
        "copies": db.scalar(select(func.coalesce(func.sum(Item.quantity), 0))),
        "cards": db.scalar(
            select(func.count(func.distinct(Printing.card_id)))
            .join(Item, Item.printing_id == Printing.id)
            .where(Item.quantity > 0)
        ),
        "printings": db.scalar(
            select(func.count(func.distinct(Item.printing_id))).where(Item.quantity > 0)
        ),
        "value": round(value, 2) if value is not None else None,
        "unpriced": unpriced or 0,
        "top": collection(db, Filters(sort="value", page_size=6))["items"],
        "last_import": health(db)["last_import"],
    }


@app.get("/api/filters/options")
def options(db: DBDep):
    result = {}
    for key, col in [
        ("folders", Item.folder),
        ("languages", Item.language),
        ("conditions", Item.condition),
        ("finishes", Item.finish),
    ]:
        result[key] = list(
            db.scalars(select(col).where(Item.quantity > 0).distinct().order_by(col))
        )
    printings = db.execute(
        select(Printing.set_code, Printing.data["set_name"].as_string(), Printing.rarity)
        .join(Item, Item.printing_id == Printing.id)
        .where(Item.quantity > 0)
        .distinct()
    ).all()
    result["sets"] = sorted(
        [{"code": code, "name": name} for code, name in {(p[0], p[1] or p[0]) for p in printings}],
        key=lambda s: s["name"],
    )
    cards = db.execute(
        select(Card.data["types"], Card.data["subtypes"], Card.data["legalities"])
        .join(Printing, Printing.card_id == Card.id)
        .join(Item, Item.printing_id == Printing.id)
        .where(Item.quantity > 0)
        .distinct()
    )
    types, subtypes, formats = set(), set(), set()
    for card_types, card_subtypes, legalities in cards:
        types.update(card_types or [])
        subtypes.update(card_subtypes or [])
        formats.update(legalities or {})
    result.update(
        types=sorted(types),
        subtypes=sorted(subtypes),
        formats=sorted(formats),
        rarities=sorted({p[2] for p in printings}),
    )
    return result


@app.post("/api/imports/preview", response_model=ImportPreview)
async def preview_import(
    db: DBDep,
    file: UploadFile = File(...),
    mode: Literal["full", "partial"] = Form("full"),
    mapping: str = Form("{}"),
    folders: str = Form("[]"),
    include_lists: bool = Form(False),
    cache_only: bool = Form(False),
):
    content = await file.read(25 * 1024 * 1024 + 1)
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(413, "El CSV supera el límite de 25 MB.")
    try:
        from pydantic import TypeAdapter

        field_mapping = TypeAdapter(dict[str, str]).validate_python(json.loads(mapping))
        scope = TypeAdapter(list[str]).validate_python(json.loads(folders))
        async with imports.write_lock:
            return await imports.preview(
                db, content, file.filename, mode, field_mapping, scope, include_lists, cache_only
            )
    except (ValueError, TypeError) as exc:
        db.rollback()
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/imports/confirm", response_model=ImportConfirmation)
async def confirm_import(request: Confirm, db: DBDep):
    async with imports.write_lock:
        return imports.confirm(db, request)


@app.get("/api/imports")
def history(db: DBDep, page: int = Query(1, ge=1)):
    records = db.scalars(
        select(Import).order_by(Import.created_at.desc()).offset((page - 1) * 20).limit(20)
    )
    return [
        {
            "id": r.id,
            "date": r.created_at,
            "filename": r.filename,
            "mode": r.mode,
            "status": r.status,
            "summary": r.data["summary"],
        }
        for r in records
    ]


@app.get("/api/scryfall/status", response_model=SyncStatus)
def sync_status(db: DBDep):
    return {
        "printings_cached": db.scalar(select(func.count(Printing.id))),
        "last_update": db.scalar(select(func.max(Printing.updated_at))),
        "busy": imports.write_lock.locked() or price_refresh.running,
        **price_refresh.status(db),
    }


@app.post("/api/scryfall/refresh/start", response_model=SyncStatus)
async def start_refresh(db: DBDep, force: bool = False):
    # Also called when reopening the browser while the hidden server is still running.
    await price_refresh.start(force=force)
    db.expire_all()
    return sync_status(db)


@app.post("/api/scryfall/refresh", response_model=RefreshResult)
async def refresh(db: DBDep):
    task = await price_refresh.start(force=True)
    if task is None:
        return {"updated": 0, "errors": []}
    await asyncio.shield(task)
    return {"updated": price_refresh.updated, "errors": price_refresh.errors}


# Serve the production build from the same localhost origin, with SPA fallback.
app.include_router(deck_router)
FRONTEND = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if FRONTEND.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path == "hedron.svg":
            return FileResponse(FRONTEND / "hedron.svg", media_type="image/svg+xml")
        if path.startswith("api/"):
            raise HTTPException(404, "Endpoint no encontrado.")
        return FileResponse(FRONTEND / "index.html")
