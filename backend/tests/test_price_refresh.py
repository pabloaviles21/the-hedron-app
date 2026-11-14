import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

from conftest import card_data, import_csv
from sqlalchemy import select

from backend.database import Session
from backend.models import CollectionItem, Printing, SyncState
from backend.services.imports import write_lock
from backend.services.price_refresh import STATE_KEY, PriceRefresh
from backend.services.scryfall import scryfall, store


def seed_many(count):
    with Session() as db:
        for index in range(count):
            id = f"fixture-{index:04}"
            store(db, card_data(id=id, oracle=id))
            db.add(
                CollectionItem(
                    printing_id=id,
                    quantity=1,
                    language="en",
                    condition="NM",
                    finish="nonfoil",
                    folder="Fixture",
                )
            )
        db.commit()


def response(identifiers):
    with Session() as db:
        return {
            "data": [
                dict(db.get(Printing, item["id"]).data, prices={"eur": "9.00", "eur_foil": None})
                for item in identifiers
            ]
        }


def test_refresh_batches_and_persists_success_across_restarts(client, monkeypatch):
    seed_many(152)
    batches = []

    async def request(path, *, identifiers, client):
        assert path == "/cards/collection"
        assert not write_lock.locked()
        batches.append(identifiers)
        return response(identifiers)

    monkeypatch.setattr(scryfall, "request", request)

    async def scenario():
        job = PriceRefresh()
        await (await job.start())
        assert [len(batch) for batch in batches] == [75, 75, 2]
        assert job.updated == 152 and job.processed == 152 and not job.errors
        # A newly constructed coordinator must consult the durable success timestamp.
        assert await PriceRefresh().start() is None
        with Session() as db:
            assert db.get(SyncState, STATE_KEY).data["last_success_at"]
            assert len(list(db.scalars(select(CollectionItem)))) == 152
            assert db.get(Printing, "fixture-0000").data["prices"]["eur"] == "9.00"

    asyncio.run(scenario())


def test_background_start_deduplicates_and_does_not_lock_inventory(client, csv_file, monkeypatch):
    import_csv(client, csv_file)

    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()

        async def request(path, *, identifiers, client):
            entered.set()
            await release.wait()
            return response(identifiers)

        monkeypatch.setattr(scryfall, "request", request)
        job = PriceRefresh()
        task = await job.start()
        await entered.wait()
        assert job.running
        assert await job.start(force=True) is task
        # An inventory operation can commit while Scryfall is still waiting.
        async with write_lock:
            with Session() as db:
                item = db.scalar(select(CollectionItem).where(CollectionItem.printing_id == "p1"))
                item.quantity += 1
                db.commit()
        release.set()
        await task
        assert job.total == 4
        with Session() as db:
            assert sum(i.quantity for i in db.scalars(select(CollectionItem))) == 9

    asyncio.run(scenario())


def test_partial_failure_preserves_prices_and_does_not_mark_complete(client, monkeypatch):
    seed_many(76)
    old_success = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    with Session() as db:
        db.add(SyncState(key=STATE_KEY, data={"last_success_at": old_success}))
        db.commit()
    calls = []

    async def request(path, *, identifiers, client):
        calls.append(identifiers)
        if len(calls) > 1:
            raise ValueError("Sin conexión")
        return response(identifiers)

    monkeypatch.setattr(scryfall, "request", request)

    async def scenario():
        job = PriceRefresh()
        await (await job.start())
        assert job.updated == 75 and job.errors
        with Session() as db:
            assert db.get(SyncState, STATE_KEY).data["last_success_at"] == old_success
            assert db.get(Printing, "fixture-0075").data["prices"]["eur"] == "2.00"
        # Avoid a retry storm when multiple tabs open while offline.
        assert await PriceRefresh().start() is None
        assert len(calls) == 2

    asyncio.run(scenario())


def test_missing_printings_preserve_previous_price_and_allow_manual_retry(
    client, csv_file, monkeypatch
):
    import_csv(client, csv_file)
    monkeypatch.setattr(scryfall, "request", AsyncMock(return_value={"data": []}))

    async def scenario():
        job = PriceRefresh()
        await (await job.start())
        assert len(job.errors) == 4 and job.updated == 0
        with Session() as db:
            assert not db.get(SyncState, STATE_KEY).data.get("last_success_at")
            assert db.get(Printing, "p1").data["prices"]["eur"] == "2.00"
        assert await job.start() is None
        await (await job.start(force=True))
        assert scryfall.request.await_count == 2

    asyncio.run(scenario())


def test_shutdown_cancels_job_without_marking_success(client, csv_file, monkeypatch):
    import_csv(client, csv_file)

    async def scenario():
        entered = asyncio.Event()

        async def request(*args, **kwargs):
            entered.set()
            await asyncio.Event().wait()

        monkeypatch.setattr(scryfall, "request", request)
        job = PriceRefresh()
        await job.start()
        await entered.wait()
        await job.close()
        assert not job.running
        with Session() as db:
            data = db.get(SyncState, STATE_KEY).data
            assert not data.get("last_success_at") and data["last_error"]

    asyncio.run(scenario())


def test_disabled_automatic_refresh_and_empty_inventory_do_not_request(
    client, csv_file, monkeypatch
):
    request = AsyncMock()
    monkeypatch.setattr(scryfall, "request", request)
    assert asyncio.run(PriceRefresh().start()) is None
    import_csv(client, csv_file)
    monkeypatch.setenv("MTG_AUTO_REFRESH", "0")
    assert asyncio.run(PriceRefresh().start()) is None
    request.assert_not_awaited()


def test_start_api_skips_fresh_prices_and_exposes_progress_fields(client, monkeypatch):
    from backend import main

    monkeypatch.setattr(main, "price_refresh", PriceRefresh())
    success = datetime.now(timezone.utc).isoformat()
    with Session() as db:
        db.add(SyncState(key=STATE_KEY, data={"last_success_at": success}))
        db.commit()
    result = client.post("/api/scryfall/refresh/start")
    assert result.status_code == 200
    assert result.json()["last_successful_refresh"] == success
    assert result.json()["running"] is False
