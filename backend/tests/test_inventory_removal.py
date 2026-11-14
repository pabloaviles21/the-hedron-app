from uuid import uuid4

from conftest import csv_bytes, import_csv
from test_decks import create, entry, save

from backend.database import DATA, Session
from backend.models import CollectionItem, Import
from backend.services.manual_provenance import recover_manual_quantities


def request_for(client, card="o1", item=None, quantity=None, **extra):
    detail = client.get("/api/cards/" + card).json()
    return {
        "id": str(uuid4()),
        "card_id": card,
        "scope": "copy" if item else "card",
        "item_id": item,
        "quantity": quantity,
        "expected_stock": detail["inventory_fingerprint"],
        **extra,
    }


def test_partial_removal_is_idempotent_and_stale_fingerprints_block(client, csv_file):
    import_csv(client, csv_file)
    copy = next(c for c in client.get("/api/cards/o1").json()["copies"] if c["printing_id"] == "p1")
    body = request_for(client, item=copy["id"], quantity=1)
    result = client.post("/api/inventory/removals", json=body)
    assert result.status_code == 200, result.text
    assert result.json()["removed"] == 1 and result.json()["remaining"] == 2
    assert client.post("/api/inventory/removals", json=body).json() == result.json()
    assert client.get("/api/stats").json()["copies"] == 7
    assert (DATA / "backups" / (body["id"] + ".db")).exists()
    assert (
        client.post("/api/inventory/removals", json={**body, "id": str(uuid4())}).status_code == 409
    )
    with Session() as db:
        assert db.get(CollectionItem, copy["id"]).quantity == 1
        assert db.get(Import, body["id"]).mode == "removal"


def test_remove_all_printings_hides_card_and_favorite_without_deleting_metadata(client, csv_file):
    import_csv(client, csv_file)
    client.post("/api/cards/o1/favorite", json={"favorite": True})
    client.post("/api/cards/o1/preferred-printing", json={"printing_id": "p2"})
    result = client.post("/api/inventory/removals", json=request_for(client))
    assert result.status_code == 200, result.text
    assert result.json()["removed"] == 3 and result.json()["remaining"] == 0
    assert client.get("/api/collection?q=Sol").json()["total"] == 0
    assert client.get("/api/favorites").json()["total"] == 0
    detail = client.get("/api/cards/o1").json()
    assert (
        detail["name"] == "Sol Ring"
        and detail["copies"] == []
        and detail["preferred_printing_id"] is None
    )
    assert client.get("/api/stats").json()["copies"] == 5


def test_removal_requires_reservation_acknowledgement_and_preserves_conflicts_and_wants(
    client, csv_file
):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry(qty=2)])
    physical = next(
        c for c in client.get("/api/cards/o1").json()["copies"] if c["printing_id"] == "p1"
    )
    d = client.post(
        f"/api/decks/{d['id']}/allocations",
        json={
            "revision": d["revision"],
            "assemble": True,
            "allocations": [
                {"entry_id": d["entries"][0]["id"], "item_id": physical["id"], "quantity": 2}
            ],
        },
    ).json()
    detail = client.get("/api/cards/o1").json()
    c = next(c for c in detail["copies"] if c["id"] == physical["id"])
    assert c["reserved_quantity"] == 2 and c["reserved_decks"][0]["id"] == d["id"]
    body = request_for(client, item=physical["id"], quantity=2)
    assert client.post("/api/inventory/removals", json=body).status_code == 409
    assert client.get("/api/stats").json()["copies"] == 8
    result = client.post("/api/inventory/removals", json={**body, "allow_conflicts": True})
    assert result.status_code == 200, result.text
    assert result.json()["affected_decks"][0]["id"] == d["id"]
    updated = client.get("/api/decks/" + d["id"]).json()
    assert (
        updated["status"] == "conflict" and updated["allocations"][0]["item_id"] == physical["id"]
    )
    assert client.get("/api/wants/" + updated["want_list_id"]).json()["copies"] == 1
    with Session() as db:
        assert db.get(CollectionItem, physical["id"]).quantity == 0


def test_removing_manual_portion_does_not_preserve_it_again_on_import(client, csv_file):
    import_csv(client, csv_file)
    added = client.post(
        "/api/inventory/additions",
        json={
            "id": str(uuid4()),
            "printing_id": "p1",
            "quantity": 3,
            "language": "en",
            "condition": "near_mint",
            "folder": "Main",
        },
    ).json()
    result = client.post(
        "/api/inventory/removals", json=request_for(client, item=added["item_id"], quantity=2)
    )
    assert result.status_code == 200, result.text
    with Session() as db:
        item = db.get(CollectionItem, added["item_id"])
        assert item.quantity == 3 and item.manual_quantity == 1
        events = [
            {"id": r.id, "created_at": r.created_at, "mode": r.mode, "data": r.data}
            for r in db.query(Import).filter_by(status="confirmed")
        ]
        assert (
            recover_manual_quantities(
                [{"id": item.id, "folder": item.folder, "quantity": item.quantity}], events
            )[item.id]
            == 1
        )
    p = import_csv(client, csv_bytes(["Elvish Mystic,4,p3,normal,en,near_mint,Main,collection"]))
    assert p["preserved_manual_copies"] == 1 and client.get("/api/stats").json()["copies"] == 5


def test_removal_invalidates_csv_preview_and_validates_card_and_quantity(client, csv_file):
    import_csv(client, csv_file)
    preview = client.post(
        "/api/imports/preview", files={"file": ("fixture.csv", csv_file, "text/csv")}
    ).json()
    detail = client.get("/api/cards/o1").json()
    copy = next(c for c in detail["copies"] if c["printing_id"] == "p1")
    body = request_for(client, item=copy["id"], quantity=1)
    for quantity in [0, 1.5, True, -1]:
        assert (
            client.post("/api/inventory/removals", json={**body, "quantity": quantity}).status_code
            == 422
        )
    assert client.post("/api/inventory/removals", json={**body, "quantity": 3}).status_code == 422
    wrong = client.get("/api/cards/o2").json()["copies"][0]["id"]
    assert (
        client.post("/api/inventory/removals", json={**body, "item_id": wrong}).status_code == 404
    )
    assert client.post("/api/inventory/removals", json=body).status_code == 200
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409
