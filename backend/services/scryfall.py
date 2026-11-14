import asyncio
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote
from uuid import UUID

import httpx
from sqlalchemy import select

from backend.models import Card, Printing, now


class Scryfall:
    def __init__(self):
        self.lock = asyncio.Lock()
        self.last = 0.0

    def client(self):
        return httpx.AsyncClient(
            timeout=20,
            headers={
                "User-Agent": "TheHedron/0.1 (local personal Magic collection)",
                "Accept": "application/json",
            },
        )

    async def request(self, path, params=None, *, identifiers=None, client=None):
        if client is None:
            async with self.client() as session:
                return await self.request(path, params, identifiers=identifiers, client=session)
        async with self.lock:
            for attempt in range(3):
                await asyncio.sleep(max(0, 0.12 - (time.monotonic() - self.last)))
                self.last = time.monotonic()
                try:
                    if identifiers is None:
                        response = await client.get(
                            "https://api.scryfall.com" + path, params=params
                        )
                    else:
                        response = await client.post(
                            "https://api.scryfall.com" + path,
                            json={"identifiers": identifiers},
                        )
                    if response.status_code == 429:
                        if attempt == 2:
                            raise ValueError(
                                "Scryfall ha limitado las consultas. Reintenta más tarde."
                            )
                        retry = response.headers.get("Retry-After", "")
                        try:
                            delay = float(retry)
                        except ValueError:
                            try:
                                delay = (
                                    parsedate_to_datetime(retry) - datetime.now(timezone.utc)
                                ).total_seconds()
                            except (TypeError, ValueError):
                                delay = 2**attempt
                        if delay > 60:
                            raise ValueError(
                                "Scryfall solicita una pausa larga. Reintenta más tarde."
                            )
                        await asyncio.sleep(max(2**attempt, delay) + 0.1)
                        continue
                    if response.status_code >= 500:
                        if attempt == 2:
                            break
                        await asyncio.sleep(min(10, 2**attempt))
                        continue
                    response.raise_for_status()
                    return response.json()
                except httpx.TransportError:
                    if attempt == 2:
                        raise ValueError(
                            "Scryfall no está disponible. Reintenta cuando haya conexión."
                        )
                    await asyncio.sleep(2**attempt)
                except httpx.HTTPStatusError as exc:
                    raise ValueError(
                        f"Scryfall: impresión no encontrada ({exc.response.status_code})."
                    ) from exc
        raise ValueError("Scryfall no respondió tras tres intentos.")

    async def resolve_many(self, rows, db, *, cache_only=False):
        """Resolve distinct IDs cache-first, then in rate-limited batches of at most 75.

        Return IDs rather than ORM objects so large imports do not retain all card JSON.
        Successful batches commit metadata only; inventory is still confirmed separately.
        """
        ids = list(dict.fromkeys(row["scryfall_id"] for row in rows if row.get("scryfall_id")))
        resolved, errors = {}, {}
        for start in range(0, len(ids), 500):
            for printing_id in db.scalars(
                select(Printing.id).where(Printing.id.in_(ids[start : start + 500]))
            ):
                resolved[printing_id] = printing_id
        stats = {
            "unique_ids": len(ids),
            "cached": len(resolved),
            "downloaded": 0,
            "requests": 0,
            "cache_only": cache_only,
        }
        missing = []
        for printing_id in ids:
            if printing_id in resolved:
                continue
            if cache_only:
                errors[printing_id] = (
                    "Impresión no disponible en la caché local. Desactiva el modo sin conexión para descargarla."
                )
                continue
            try:
                UUID(printing_id)
                missing.append(printing_id)
            except ValueError:
                errors[printing_id] = "Scryfall ID inválido: debe ser un UUID."
        if missing:
            async with self.client() as client:
                for start in range(0, len(missing), 75):
                    batch = missing[start : start + 75]
                    try:
                        stats["requests"] += 1
                        payload = await self.request(
                            "/cards/collection",
                            identifiers=[{"id": id} for id in batch],
                            client=client,
                        )
                    except ValueError as exc:
                        # One outage must not trigger three retries for every remaining card.
                        errors.update({id: str(exc) for id in missing[start:]})
                        break
                    returned = {card["id"]: card for card in payload.get("data", [])}
                    for printing_id in batch:
                        if printing_id not in returned:
                            errors[printing_id] = (
                                "Scryfall no encuentra esta impresión. Revisa el ID en el CSV."
                            )
                            continue
                        store(db, returned[printing_id])
                        resolved[printing_id] = printing_id
                        stats["downloaded"] += 1
                    db.commit()
        return resolved, errors, stats

    async def resolve(self, row, db, *, cache_only=False):
        if row.get("scryfall_id"):
            cached = db.get(Printing, row["scryfall_id"])
            if cached:
                return cached
            if cache_only:
                raise ValueError("Impresión no disponible en la caché local.")
            data = await self.request("/cards/" + quote(row["scryfall_id"], safe=""))
        elif row.get("set_code") and row.get("collector_number"):
            cached = db.scalar(
                select(Printing).where(
                    Printing.set_code == row["set_code"],
                    Printing.collector_number == row["collector_number"],
                )
            )
            if cached:
                return cached
            if cache_only:
                raise ValueError("Impresión no disponible en la caché local.")
            data = await self.request(
                "/cards/"
                + quote(row["set_code"], safe="")
                + "/"
                + quote(row["collector_number"], safe="")
            )
        elif row.get("set_code") and row.get("name"):
            if cache_only:
                raise ValueError(
                    "Se requiere Scryfall ID o expansión/número en caché para resolver sin conexión."
                )
            # Do not silently choose one art when several owned printings are possible.
            name = row["name"].replace('"', "").replace("\\", "")
            result = await self.request(
                "/cards/search",
                {"q": f'!"{name}" set:{row["set_code"]}', "unique": "prints"},
            )
            if result.get("total_cards") != 1:
                raise ValueError(
                    "Nombre y expansión son ambiguos. Añade el número de colección o Scryfall ID."
                )
            data = result["data"][0]
        else:
            raise ValueError(
                "Hace falta Scryfall ID o código de expansión con número de colección o nombre exacto para identificar la impresión con certeza."
            )
        return store(db, data)


def store(db, data):
    data = dict(data)
    types, subtypes = set(), set()
    for line in [f.get("type_line", "") for f in data.get("card_faces", [])] or [
        data.get("type_line", "")
    ]:
        parts = line.split("—")
        types.update(parts[0].split())
        if len(parts) > 1:
            subtypes.update(parts[1].split())
    data["types"], data["subtypes"] = sorted(types), sorted(subtypes)
    if "colors" not in data:
        data["colors"] = sorted(
            {c for face in data.get("card_faces", []) for c in face.get("colors", [])}
        )
    # Some catalog entries have no Oracle ID: keep each such printing separate.
    oracle = data.get("oracle_id") or ("printing:" + data["id"])
    card = db.get(Card, oracle)
    if not card:
        card = Card(id=oracle, name=data["name"], cmc=data.get("cmc", 0), data=data)
        db.add(card)
    else:
        card.name, card.cmc, card.data = data["name"], data.get("cmc", 0), data
    db.flush()
    printing = db.get(Printing, data["id"])
    if not printing:
        printing = Printing(
            id=data["id"],
            card_id=oracle,
            set_code=data["set"],
            collector_number=data["collector_number"],
            rarity=data["rarity"],
            data=data,
        )
        db.add(printing)
    printing.data, printing.updated_at = data, now()
    db.flush()
    return printing


scryfall = Scryfall()
