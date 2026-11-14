import asyncio
from unittest.mock import AsyncMock
from uuid import UUID

from conftest import card_data, csv_bytes, import_csv
from sqlalchemy import select

from backend.database import Session
from backend.models import Printing
from backend.services.scryfall import Scryfall, scryfall


def ids(count):
    return [str(UUID(int=i + 1)) for i in range(count)]


def test_batches_deduplicate_and_map_out_of_order_results(client, monkeypatch):
    printing_ids = ids(152)
    calls = []

    async def request(path, *, identifiers, client):
        assert path == "/cards/collection"
        calls.append((identifiers, client))
        # The API need not return results in the requested order.
        return {"data": [card_data(i["id"], oracle="shared-oracle") for i in reversed(identifiers)]}

    monkeypatch.setattr(scryfall, "request", request)
    content = csv_bytes(
        [f"Fixture,1,{id},normal,en,NM,Main,collection" for id in printing_ids + printing_ids[:3]]
    )
    preview = import_csv(client, content)
    assert [len(c[0]) for c in calls] == [75, 75, 2]
    assert len({id(c[1]) for c in calls}) == 1
    assert preview["recognized_copies"] == 155
    assert preview["resolution"]["downloaded"] == 152
    assert client.get("/api/stats").json()["copies"] == 155
    # All IDs now resolve from one set of local queries, with no API requests.
    calls.clear()
    second = import_csv(client, content, cache_only="true")
    assert not calls
    assert second["resolution"]["cached"] == 152
    assert second["new_copies"] == second["removed_copies"] == 0


def test_missing_batch_ids_block_confirmation(client, monkeypatch):
    a, b = ids(2)
    monkeypatch.setattr(
        scryfall,
        "request",
        AsyncMock(return_value={"data": [card_data(a)], "not_found": [{"id": b}]}),
    )
    preview = client.post(
        "/api/imports/preview",
        files={
            "file": (
                "fixture.csv",
                csv_bytes([f"Fixture,1,{id},normal,en,NM,Main,collection" for id in [a, b, b]]),
            )
        },
    ).json()
    assert preview["recognized_rows"] == 1
    assert len(preview["unresolved"]) == 2
    assert not preview["can_confirm"]
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409


def test_network_outage_stops_remaining_batches_and_keeps_cache(client, monkeypatch):
    printing_ids = ids(151)
    calls = []

    async def request(path, *, identifiers, client):
        calls.append(identifiers)
        if len(calls) == 2:
            raise ValueError("Scryfall sin conexión")
        return {"data": [card_data(i["id"]) for i in identifiers]}

    monkeypatch.setattr(scryfall, "request", request)
    preview = client.post(
        "/api/imports/preview",
        files={
            "file": (
                "fixture.csv",
                csv_bytes([f"Fixture,1,{id},normal,en,NM,Main,collection" for id in printing_ids]),
            )
        },
    ).json()
    assert len(calls) == 2
    assert preview["recognized_rows"] == 75
    assert len(preview["unresolved"]) == 76
    with Session() as db:
        assert len(list(db.scalars(select(Printing.id).where(Printing.id.in_(printing_ids))))) == 75
    assert client.get("/api/stats").json()["copies"] == 0


def test_cache_only_never_requests_scryfall_or_confirms_incomplete_file(client, monkeypatch):
    request = AsyncMock(side_effect=AssertionError("No network allowed"))
    monkeypatch.setattr(scryfall, "request", request)
    for content in [
        csv_bytes([f"Fixture,1,{ids(1)[0]},normal,en,NM,Main,collection"]),
        b"Name,Quantity,Set code,Collector number\nFixture,1,missing,1",
        b"Name,Quantity,Set code\nFixture,1,missing",
    ]:
        preview = client.post(
            "/api/imports/preview",
            files={"file": ("fixture.csv", content)},
            data={"cache_only": "true"},
        ).json()
        assert not preview["can_confirm"] and len(preview["unresolved"]) == 1
    request.assert_not_called()


def test_request_posts_identifiers_with_headers_and_reuses_client(client):
    import httpx

    calls = []

    def handle(request):
        import json

        calls.append(request)
        assert request.method == "POST"
        assert request.headers["User-Agent"].startswith("TheHedron/")
        assert json.loads(request.content)["identifiers"] == [{"id": ids(1)[0]}]
        return httpx.Response(200, json={"data": []})

    async def run():
        service = Scryfall()
        async with service.client() as session:
            # Use a dedicated mock client with the same production headers.
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(handle), headers=session.headers
            ) as mock:
                return await service.request(
                    "/cards/collection", identifiers=[{"id": ids(1)[0]}], client=mock
                )

    assert asyncio.run(run()) == {"data": []}
    assert len(calls) == 1
