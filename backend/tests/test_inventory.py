from unittest.mock import AsyncMock
from uuid import uuid4

from conftest import card_data, import_csv

from backend.database import DATA, Session
from backend.models import CollectionItem
from backend.services.scryfall import scryfall, store


def test_manual_addition_is_idempotent_and_preserves_existing_inventory_id(client, csv_file):
    import_csv(client, csv_file)
    with Session() as db:
        item = db.query(CollectionItem).filter_by(printing_id="p1").one()
        old_id = item.id
    request = {
        "id": str(uuid4()),
        "printing_id": "p1",
        "quantity": 2,
        "language": "en",
        "condition": "near_mint",
        "finish": "nonfoil",
        "folder": "Main",
    }
    first = client.post("/api/inventory/additions", json=request)
    assert first.status_code == 200, first.text
    assert first.json()["item_id"] == old_id and first.json()["quantity"] == 4
    assert client.post("/api/inventory/additions", json=request).json() == first.json()
    assert client.get("/api/stats").json()["copies"] == 10
    assert (DATA / "backups" / (request["id"] + ".db")).exists()
    assert (
        client.post("/api/inventory/additions", json={**request, "quantity": 3}).status_code == 409
    )
    history = client.get("/api/imports").json()
    assert history[0]["mode"] == "manual" and history[0]["summary"]["recognized_copies"] == 2


def test_manual_addition_validates_printing_finish_quantity_and_detects_stale_csv(client, csv_file):
    import_csv(client, csv_file)
    with Session() as db:
        store(db, card_data("digital-print", "digital-card", "Digital Fixture", games=["arena"]))
        db.commit()
    preview = client.post(
        "/api/imports/preview", files={"file": ("fixture.csv", csv_file, "text/csv")}
    ).json()
    body = {"id": str(uuid4()), "printing_id": "p1", "quantity": 1}
    for changes in [{"quantity": 0}, {"quantity": 1.5}, {"quantity": True}, {"finish": "etched"}]:
        assert client.post("/api/inventory/additions", json={**body, **changes}).status_code == 422
    assert (
        client.post("/api/inventory/additions", json={**body, "printing_id": "missing"}).status_code
        == 404
    )
    assert (
        client.post(
            "/api/inventory/additions", json={**body, "printing_id": "digital-print"}
        ).status_code
        == 422
    )
    assert client.get("/api/inventory/catalog?q=Digital").json()["total"] == 0
    assert client.get("/api/stats").json()["copies"] == 8
    assert client.post("/api/inventory/additions", json=body).status_code == 200
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409
    assert client.get("/api/decks").json()["total"] == 0


def test_manual_catalog_caches_external_printings_without_adding_inventory(client, monkeypatch):
    response = AsyncMock(
        return_value={
            "data": [card_data("unowned-print", "unowned-card", "New Fixture")],
            "has_more": False,
        }
    )
    monkeypatch.setattr(scryfall, "request", response)
    path = "/api/inventory/catalog?q=New&online=true"
    result = client.get(path).json()
    assert result["items"][0]["id"] == "unowned-print"
    assert client.get(path).status_code == 200 and response.await_count == 1
    assert client.get("/api/stats").json()["copies"] == 0
    assert client.get("/api/inventory/catalog?q=New").json()["total"] == 1
    response.side_effect = ValueError("Sin conexión")
    fallback = client.get("/api/inventory/catalog?q=Sol&online=true").json()
    assert fallback["warning"] and len(fallback["items"]) == 2


def test_commander_guided_catalog_requires_eligible_commander_then_legal_identity(client):
    with Session() as db:
        store(
            db,
            card_data(
                "green-p",
                "green-c",
                "Green Leader",
                colors=["G"],
                type_line="Legendary Creature — Elf",
            ),
        )
        store(
            db,
            card_data(
                "red-p", "red-c", "Red Leader", colors=["R"], type_line="Legendary Creature — Human"
            ),
        )
        store(
            db,
            card_data(
                "pw-p",
                "pw-c",
                "Special Leader",
                type_line="Legendary Planeswalker",
                oracle_text="Special Leader can be your commander.",
            ),
        )
        store(
            db,
            card_data(
                "banned-p",
                "banned-c",
                "Banned Fixture",
                colors=["G"],
                legalities={"commander": "banned"},
            ),
        )
        db.commit()
    deck = client.post("/api/decks", json={"name": "Commander", "format": "commander"}).json()
    path = f"/api/decks/{deck['id']}/catalog?source=catalog"
    initial = client.get(path).json()
    assert {c["card_id"] for c in initial["items"]} == {"green-c", "red-c", "pw-c"}
    body = {
        k: deck[k] for k in ("name", "format", "description", "cover_id", "settings", "revision")
    }
    saved = client.put(
        f"/api/decks/{deck['id']}",
        json={**body, "entries": [{"card_id": "green-c", "zone": "commander", "quantity": 1}]},
    ).json()
    assert saved["entries"]
    result = client.get(path + "&zone=main&compatible=false&legal=false").json()
    ids = {c["card_id"] for c in result["items"]}
    assert (
        "o1" in ids
        and "o2" in ids
        and "red-c" not in ids
        and "o3" not in ids
        and "banned-c" not in ids
    )
    assert client.get(path + "&zone=commander").json()["total"] == 0


def test_commander_partner_picker_allows_union_of_identities(client):
    with Session() as db:
        for color, oracle in [("G", "g"), ("R", "r")]:
            store(
                db,
                card_data(
                    oracle + "-p",
                    oracle,
                    oracle.upper(),
                    colors=[color],
                    type_line="Legendary Creature — Human",
                    oracle_text="Partner",
                ),
            )
        db.commit()
    deck = client.post("/api/decks", json={"name": "Partners", "format": "commander"}).json()
    body = {
        k: deck[k] for k in ("name", "format", "description", "cover_id", "settings", "revision")
    }
    client.put(
        f"/api/decks/{deck['id']}",
        json={**body, "entries": [{"card_id": "g", "zone": "commander", "quantity": 1}]},
    )
    result = client.get(f"/api/decks/{deck['id']}/catalog?source=catalog&zone=commander").json()
    assert [c["card_id"] for c in result["items"]] == ["r"]
