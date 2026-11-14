"""Nonblocking, batched refresh with a durable 24-hour success timestamp."""

import asyncio
import logging
import os
from contextlib import suppress
from datetime import datetime, timedelta, timezone

from sqlalchemy import exists, or_, select

from backend.database import Session
from backend.models import CollectionItem, DeckEntry, Printing, SyncState, WantEntry, now
from backend.services.imports import write_lock
from backend.services.scryfall import scryfall, store

log = logging.getLogger(__name__)
STATE_KEY = "prices"


class PriceRefresh:
    def __init__(self):
        self.task = None
        self.guard = asyncio.Lock()
        self.total = self.processed = self.updated = 0
        self.started_at = self.finished_at = None
        self.errors = []

    @property
    def running(self):
        return self.task is not None and not self.task.done()

    def status(self, db):
        state = db.get(SyncState, STATE_KEY)
        data = state.data if state else {}
        return {
            "running": self.running,
            "total": self.total,
            "processed": self.processed,
            "updated": self.updated,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "last_successful_refresh": data.get("last_success_at"),
            "last_refresh_error": data.get("last_error"),
            "automatic_refresh": os.getenv("MTG_AUTO_REFRESH", "1") != "0",
        }

    async def start(self, *, force=False):
        async with self.guard:
            if self.running:
                return self.task
            if not force and os.getenv("MTG_AUTO_REFRESH", "1") == "0":
                return None
            with Session() as db:
                state = db.get(SyncState, STATE_KEY)
                data = dict(state.data) if state else {}
                current = datetime.now(timezone.utc)
                if not force:
                    for field, interval in [
                        ("last_success_at", timedelta(hours=24)),
                        ("last_attempt_at", timedelta(minutes=5)),
                    ]:
                        if data.get(field):
                            try:
                                if current - datetime.fromisoformat(data[field]) < interval:
                                    return None
                            except (TypeError, ValueError):
                                pass
                ids = list(
                    db.scalars(
                        select(Printing.id)
                        .where(
                            or_(
                                exists().where(
                                    CollectionItem.printing_id == Printing.id,
                                    CollectionItem.quantity > 0,
                                ),
                                exists().where(WantEntry.printing_id == Printing.id),
                                exists().where(
                                    DeckEntry.printing_id == Printing.id, DeckEntry.quantity > 0
                                ),
                            )
                        )
                        .order_by(Printing.id)
                    )
                )
            if not ids:
                return None
            self.total, self.processed, self.updated = len(ids), 0, 0
            self.started_at, self.finished_at, self.errors = now(), None, []
            async with write_lock:
                with Session() as db:
                    state = db.get(SyncState, STATE_KEY) or SyncState(key=STATE_KEY, data={})
                    state.data = {
                        **state.data,
                        "last_attempt_at": self.started_at,
                        "last_error": None,
                    }
                    db.add(state)
                    db.commit()
            self.task = asyncio.create_task(self.run(ids), name="the-hedron-price-refresh")
            return self.task

    async def run(self, ids):
        try:
            # Reuse one connection pool; no inventory write lock during network requests.
            async with scryfall.client() as client:
                for start in range(0, len(ids), 75):
                    if start:
                        # Collection batches are heavier than single-card requests.
                        # Pace the background job conservatively, without blocking the UI.
                        await asyncio.sleep(1)
                    batch = ids[start : start + 75]
                    try:
                        payload = await scryfall.request(
                            "/cards/collection",
                            identifiers=[{"id": id} for id in batch],
                            client=client,
                        )
                    except ValueError as exc:
                        self.errors.append({"id": batch[0], "error": str(exc)})
                        break
                    returned = {
                        card["id"]: card
                        for card in payload.get("data", [])
                        if card.get("id") in batch
                    }
                    async with write_lock:
                        with Session() as db:
                            for card in returned.values():
                                store(db, card)
                            db.commit()
                    self.updated += len(returned)
                    self.processed += len(batch)
                    for id in batch:
                        if id not in returned:
                            self.errors.append(
                                {
                                    "id": id,
                                    "error": "Scryfall no devolvió esta impresión; conserva su precio anterior.",
                                }
                            )
        except asyncio.CancelledError:
            self.errors.append(
                {"id": "", "error": "Actualización interrumpida al cerrar el servidor."}
            )
            raise
        except Exception:
            log.exception("Price refresh failed")
            self.errors.append(
                {
                    "id": "",
                    "error": "No se pudo completar la actualización. Se conservan los datos ya guardados.",
                }
            )
        finally:
            self.finished_at = now()
            async with write_lock:
                with Session() as db:
                    state = db.get(SyncState, STATE_KEY) or SyncState(key=STATE_KEY, data={})
                    data = dict(state.data)
                    if not self.errors and self.updated == self.total:
                        data["last_success_at"] = self.finished_at
                    data["last_error"] = self.errors[0]["error"] if self.errors else None
                    state.data = data
                    db.add(state)
                    db.commit()

    async def close(self):
        if self.running:
            self.task.cancel()
            with suppress(asyncio.CancelledError):
                await self.task


price_refresh = PriceRefresh()
