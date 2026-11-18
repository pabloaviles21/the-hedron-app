from unittest.mock import AsyncMock
from uuid import uuid4

from conftest import card_data, csv_bytes, import_csv
from test_decks import create, entry, save

from backend.database import Session
from backend.services.scryfall import scryfall, store


def want(client, name="Compra de prueba"):
    r = client.post("/api/wants", json={"name": name})
    assert r.status_code == 200, r.text
    return r.json()


def add(client, w, printing="p1", quantity=1, finish="nonfoil"):
    r = client.post(
        f"/api/wants/{w['id']}/entries",
        json={
            "revision": w["revision"],
            "printing_id": printing,
            "quantity": quantity,
            "finish": finish,
        },
    )
    assert r.status_code == 200, r.text
    return r.json()


def test_independent_wants_prices_quantities_and_inventory_are_separate(client):
    w = add(client, want(client), quantity=2)
    assert w["total"] == 4 and w["copies"] == 2 and not w["automatic"]
    w = add(client, w, "p2", finish="foil")
    assert w["partial"] and w["unknown_copies"] == 1 and w["total"] == 4
    assert client.get("/api/stats").json()["copies"] == 0
    first = next(e for e in w["items"] if e["printing_id"] == "p1")
    changed = client.put(
        f"/api/wants/{w['id']}/entries/{first['id']}",
        json={"revision": w["revision"], "quantity": 3},
    ).json()
    assert changed["total"] == 6
    assert (
        client.put(
            f"/api/wants/{w['id']}/entries/{first['id']}",
            json={"revision": w["revision"], "quantity": 10},
        ).status_code
        == 409
    )
    renamed = client.put(
        f"/api/wants/{w['id']}",
        json={"revision": changed["revision"], "name": "Otra compra", "notes": "Para más adelante"},
    ).json()
    assert renamed["name"] == "Otra compra"
    assert client.delete(f"/api/wants/{w['id']}?revision={renamed['revision']}").status_code == 200
    assert client.get("/api/wants").json()["items"] == []


def test_automatic_wants_aggregate_zones_exclude_basics_and_maybeboard(client, csv_file):
    import_csv(client, csv_file)
    with Session() as db:
        store(
            db,
            card_data("basic-p", "basic-c", "Basic Fixture", type_line="Basic Snow Land — Island"),
        )
        db.commit()
    d = save(
        client,
        create(client),
        [
            entry(qty=4),
            entry(qty=1, zone="side"),
            entry("o2", 4),
            entry("o3", 99, "maybe"),
            entry("basic-c", 100),
        ],
    )
    lists = client.get("/api/wants").json()["items"]
    assert len(lists) == 1
    w = lists[0]
    assert w["automatic"] and w["id"] == d["want_list_id"]
    assert len(w["items"]) == 1 and w["items"][0]["card_id"] == "o1" and w["copies"] == 2
    assert w["total"] == 4
    assert (
        client.put(
            f"/api/wants/{w['id']}/entries/{w['items'][0]['id']}",
            json={"revision": w["revision"], "quantity": 1},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/wants/{w['id']}?revision={w['revision']}").status_code == 409
    d = save(client, d, [entry(qty=2)], name="Nuevo nombre")
    updated = client.get(f"/api/wants/{w['id']}").json()
    assert (
        updated["empty"] and updated["total"] == 0 and updated["name"] == "Faltantes · Nuevo nombre"
    )
    d = save(client, d, [entry(qty=5)])
    assert client.get("/api/wants").json()["items"][0]["id"] == w["id"]


def test_manual_extras_in_linked_lists_persist_edit_and_duplicate_without_touching_deck(
    client, csv_file
):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry(qty=5)])
    w = client.get(f"/api/wants/{d['want_list_id']}").json()
    w = add(client, w, "p1", 1)
    assert w["automatic"] and w["copies"] == 3 and w["total"] == 6
    assert sorted((e["automatic"], e["quantity"]) for e in w["items"]) == [(False, 1), (True, 2)]
    copy = client.post(f"/api/wants/{w['id']}/duplicate?revision={w['revision']}").json()
    assert len(copy["items"]) == 1 and copy["items"][0]["quantity"] == 3 and not copy["automatic"]
    manual = next(e for e in w["items"] if not e["automatic"])
    w = client.put(
        f"/api/wants/{w['id']}/entries/{manual['id']}",
        json={"revision": w["revision"], "quantity": 2},
    ).json()
    assert w["copies"] == 4
    d = save(client, d, [entry(qty=2)], name="Nuevo")
    import_csv(client, csv_file)
    w = client.get(f"/api/wants/{w['id']}").json()
    assert w["copies"] == 2 and len(w["items"]) == 1 and not w["items"][0]["automatic"]
    assert w["name"] == "Faltantes · Nuevo"
    assert client.get(f"/api/decks/{d['id']}").json()["main_count"] == 2
    assert client.get("/api/stats").json()["copies"] == 8
    assert client.delete(
        f"/api/wants/{w['id']}/entries/{manual['id']}?revision={w['revision']}"
    ).json()["empty"]


def test_automatic_lists_follow_manual_additions_and_csv_replacement(client, csv_file):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry(qty=5)])
    w = client.get("/api/wants").json()["items"][0]
    assert w["copies"] == 2
    r = client.post(
        "/api/inventory/additions",
        json={
            "id": str(uuid4()),
            "printing_id": "p1",
            "quantity": 2,
            "language": "en",
            "condition": "near_mint",
            "folder": "Main",
        },
    )
    assert r.status_code == 200, r.text
    assert client.get(f"/api/wants/{w['id']}").json()["empty"]
    import_csv(client, csv_file)
    assert client.get(f"/api/wants/{w['id']}").json()["copies"] == 2
    assert client.get("/api/stats").json()["copies"] == 8
    assert client.get("/api/decks/" + d["id"]).json()["want_list_id"] == w["id"]


def test_reduced_inventory_creates_missing_list_for_previously_complete_deck(client, csv_file):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry(qty=3)])
    assert d["want_list_id"] is None
    import_csv(client, csv_bytes(["Elvish Mystic,1,p3,normal,en,near_mint,Main,collection"]))
    w = client.get("/api/wants").json()["items"][0]
    assert w["source_deck_id"] == d["id"] and w["copies"] == 3
    import_csv(client, csv_file)
    assert client.get(f"/api/wants/{w['id']}").json()["empty"]


def test_copy_is_independent_and_deleting_deck_cascades_only_automatic_list(client):
    d = save(client, create(client), [entry(qty=2)])
    w = client.get("/api/wants").json()["items"][0]
    copy = client.post(f"/api/wants/{w['id']}/duplicate?revision={w['revision']}").json()
    assert not copy["automatic"] and copy["copies"] == 2
    assert client.delete(f"/api/decks/{d['id']}?revision={d['revision']}").status_code == 200
    assert client.get(f"/api/wants/{w['id']}").status_code == 404
    assert client.get(f"/api/wants/{copy['id']}").json()["copies"] == 2


def test_wants_price_refresh_is_explicit_and_preserves_previous_data_on_outage(client, monkeypatch):
    w = add(client, want(client), quantity=2)
    request = AsyncMock(return_value={"data": [card_data(price="5.00")]})
    monkeypatch.setattr(scryfall, "request", request)
    assert client.get(f"/api/wants/{w['id']}").json()["total"] == 4
    assert request.await_count == 0
    result = client.post(f"/api/wants/{w['id']}/refresh?revision={w['revision']}").json()
    assert result["updated"] == 1 and result["list"]["total"] == 10
    assert request.call_args.kwargs["identifiers"] == [{"id": "p1"}]
    request.side_effect = ValueError("Sin conexión")
    failed = client.post(f"/api/wants/{w['id']}/refresh?revision={w['revision']}").json()
    assert failed["warning"] and failed["list"]["total"] == 10
    assert client.get("/api/stats").json()["copies"] == 0


def test_unknown_and_zero_prices_and_decimal_totals(client):
    w = add(client, want(client), "p2", 3, "foil")
    assert w["total"] is None and w["unknown_copies"] == 3
    with Session() as db:
        store(db, card_data(price="0.10", foil="0.20"))
        db.commit()
    w = add(client, w, "p1", 1, "nonfoil")
    w = add(client, w, "p1", 1, "foil")
    assert w["total"] == 0.3 and w["partial"]
    with Session() as db:
        store(db, card_data(price="0.00", foil="0.00"))
        db.commit()
    value = client.get(f"/api/wants/{w['id']}").json()
    assert value["total"] == 0 and value["unknown_copies"] == 3


def test_deck_import_duplication_and_archive_have_automatic_lists(client):
    preview = client.post("/api/decks/imports/preview", json={"text": "4 Sol Ring"}).json()
    d = client.post(
        "/api/decks/imports/confirm",
        json={"token": preview["token"], "name": "Importado", "format": "custom"},
    ).json()
    assert d["want_list_id"]
    copy = client.post(
        f"/api/decks/{d['id']}/actions?revision={d['revision']}", json={"action": "duplicate"}
    ).json()
    assert copy["want_list_id"] and copy["want_list_id"] != d["want_list_id"]
    archived = client.post(
        f"/api/decks/{d['id']}/actions?revision={d['revision']}", json={"action": "archive"}
    ).json()
    assert len(client.get("/api/wants").json()["items"]) == 1
    client.post(
        f"/api/decks/{d['id']}/actions?revision={archived['revision']}",
        json={"action": "unarchive"},
    )
    assert len(client.get("/api/wants").json()["items"]) == 2


def test_manual_wants_validate_amount_and_list_ownership(client):
    a = add(client, want(client))
    b = want(client, "Otra lista")
    row = a["items"][0]
    assert (
        client.put(
            f"/api/wants/{b['id']}/entries/{row['id']}",
            json={"revision": b["revision"], "quantity": 2},
        ).status_code
        == 404
    )
    for quantity in [0, 1.5, True, 1001]:
        assert (
            client.post(
                f"/api/wants/{b['id']}/entries",
                json={"revision": b["revision"], "printing_id": "p1", "quantity": quantity},
            ).status_code
            == 422
        )
    assert (
        client.post(
            f"/api/wants/{b['id']}/entries",
            json={
                "revision": b["revision"],
                "printing_id": "p1",
                "quantity": 1,
                "finish": "etched",
            },
        ).status_code
        == 422
    )
