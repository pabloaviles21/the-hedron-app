from unittest.mock import AsyncMock

from conftest import card_data
from test_decks import create, entry, save
from test_wants import add, want

from backend.database import Session
from backend.services.scryfall import scryfall, store


def test_catalog_groups_before_pagination_and_lists_all_printings(client, monkeypatch):
    result = client.get("/api/inventory/catalog?q=Sol&unique=cards").json()
    assert len(result["items"]) == result["total"] == 1
    assert result["items"][0]["card_id"] == "o1"
    versions = client.get("/api/inventory/catalog?card_id=o1").json()
    assert {p["id"] for p in versions["items"]} == {"p1", "p2"}
    assert versions["items"][0]["prices"]
    request = AsyncMock(return_value={"data": [card_data()], "has_more": False})
    monkeypatch.setattr(scryfall, "request", request)
    assert client.get("/api/inventory/catalog?q=Sol&unique=cards&online=true").status_code == 200
    assert request.call_args.args[1]["unique"] == "cards"
    client.get("/api/inventory/catalog?card_id=o1&online=true")
    assert request.call_args.args[1]["q"] == "oracleid:o1 game:paper"
    assert request.call_args.args[1]["unique"] == "prints"


def test_text_round_trip_preserves_prints_finishes_and_quantities_without_inventory(client):
    original = add(client, want(client), "p1", 2, "foil")
    original = add(client, original, "p2", 3)
    text = client.get(f"/api/wants/{original['id']}/text").json()["text"]
    assert "2 Sol Ring (CMM) 1 [foil]" in text
    target = want(client)
    preview = client.post(f"/api/wants/{target['id']}/text/preview", json={"text": text}).json()
    assert preview["can_confirm"] and preview["copies"] == 5
    assert client.get(f"/api/wants/{target['id']}").json()["empty"]
    body = {
        "revision": target["revision"],
        "entries": [
            {k: e[k] for k in ("printing_id", "finish", "quantity")} for e in preview["entries"]
        ],
    }
    result = client.post(f"/api/wants/{target['id']}/text/confirm", json=body)
    assert result.status_code == 200, result.text
    assert {(e["printing_id"], e["finish"], e["quantity"]) for e in result.json()["items"]} == {
        ("p1", "foil", 2),
        ("p2", "nonfoil", 3),
    }
    assert client.post(f"/api/wants/{target['id']}/text/confirm", json=body).status_code == 409
    assert client.get("/api/stats").json()["copies"] == 0


def test_plain_names_duplicate_lines_limits_and_invalid_finishes_are_reviewed(client, monkeypatch):
    w = want(client)
    prefix = f"/api/wants/{w['id']}/text"
    p = client.post(prefix + "/preview", json={"text": "2 Sol Ring\n3x Sol Ring"}).json()
    assert p["can_confirm"] and len(p["entries"]) == 1 and p["copies"] == 5
    with Session() as db:
        store(db, card_data("only", "only-card", "Only Nonfoil", finishes=["nonfoil"]))
        db.commit()
    monkeypatch.setattr(scryfall, "request", AsyncMock(side_effect=ValueError("Offline")))
    for text in [
        "0 Sol Ring",
        "1001 Sol Ring",
        "600 Sol Ring\n600 Sol Ring",
        "1 Missing Card",
        "1 Only Nonfoil [foil]",
    ]:
        p = client.post(prefix + "/preview", json={"text": text}).json()
        assert not p["can_confirm"] and p["errors"]
    w = add(client, w, quantity=999)
    response = client.post(
        prefix + "/confirm",
        json={
            "revision": w["revision"],
            "entries": [{"printing_id": "p2", "quantity": 1}, {"printing_id": "p1", "quantity": 2}],
        },
    )
    assert response.status_code == 422
    assert client.get(f"/api/wants/{w['id']}").json()["copies"] == 999


def test_automatic_lists_accept_manual_text_import_without_changing_shortages(client):
    d = save(client, create(client), [entry(qty=2)])
    id = d["want_list_id"]
    assert client.get(f"/api/wants/{id}/text").status_code == 200
    assert client.post(f"/api/wants/{id}/text/preview", json={"text": "1 Sol Ring"}).json()[
        "can_confirm"
    ]
    assert (
        client.post(
            f"/api/wants/{id}/text/confirm",
            json={"revision": 1, "entries": [{"printing_id": "p1", "quantity": 1}]},
        ).status_code
        == 200
    )
    result = client.get(f"/api/wants/{id}").json()
    assert result["copies"] == 3
    assert sorted((e["automatic"], e["quantity"]) for e in result["items"]) == [
        (False, 1),
        (True, 2),
    ]
