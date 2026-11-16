from uuid import uuid4

from conftest import csv_bytes, import_csv

from backend.database import Session
from backend.models import CollectionItem, Import
from backend.services.manual_provenance import recover_manual_quantities


def add(client, printing="p1", quantity=2, folder="Main"):
    result = client.post(
        "/api/inventory/additions",
        json={
            "id": str(uuid4()),
            "printing_id": printing,
            "quantity": quantity,
            "folder": folder,
            "language": "en",
            "condition": "near_mint",
            "finish": "nonfoil",
        },
    )
    assert result.status_code == 200, result.text
    return result.json()


def test_absent_manual_record_survives_full_import_repeatedly(client, csv_file):
    import_csv(client, csv_file)
    manual = add(client, "p4", 3, "Manual")
    for _ in range(2):
        preview = import_csv(client, csv_file)
        assert preview["recognized_copies"] == 8
        assert preview["preserved_manual_copies"] == 3 and preview["removed_copies"] == 0
        assert client.get("/api/stats").json()["copies"] == 11
    with Session() as db:
        item = db.get(CollectionItem, manual["item_id"])
        assert item.quantity == item.manual_quantity == 3


def test_mixed_record_keeps_only_manual_portion_when_absent(client, csv_file):
    import_csv(client, csv_file)
    manual = add(client, quantity=3)
    assert manual["quantity"] == 5
    csv = csv_bytes(["Elvish Mystic,4,p3,normal,en,near_mint,Main,collection"])
    preview = import_csv(client, csv)
    assert preview["preserved_manual_copies"] == 3 and preview["removed_copies"] == 4
    assert client.get("/api/stats").json()["copies"] == 7
    with Session() as db:
        assert db.get(CollectionItem, manual["item_id"]).quantity == 3
    assert import_csv(client, csv)["removed_copies"] == 0


def test_matching_csv_absorbs_manual_quantity_without_double_count_or_resurrection(
    client, csv_file
):
    import_csv(client, csv_file)
    manual = add(client, quantity=3)
    csv = csv_bytes(["Sol Ring,4,p1,normal,en,near_mint,Main,collection"])
    result = import_csv(client, csv)
    assert result["preserved_manual_copies"] == 0
    assert client.get("/api/stats").json()["copies"] == 4
    with Session() as db:
        item = db.get(CollectionItem, manual["item_id"])
        assert item.quantity == 4 and item.manual_quantity == 0
    import_csv(client, csv_bytes(["Elvish Mystic,1,p3,normal,en,near_mint,Main,collection"]))
    assert client.get("/api/collection?q=Sol").json()["total"] == 0


def test_partial_empty_scope_preserves_manual_portion_and_other_folders(client, csv_file):
    import_csv(client, csv_file)
    add(client, quantity=2)
    content = csv_bytes([])
    preview = client.post(
        "/api/imports/preview",
        files={"file": ("empty.csv", content, "text/csv")},
        data={"mode": "partial", "folders": '["Main"]'},
    ).json()
    assert preview["preserved_manual_copies"] == 2 and preview["recognized_copies"] == 0
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409
    assert (
        client.post(
            "/api/imports/confirm", json={"id": preview["id"], "allow_empty_scope": True}
        ).status_code
        == 200
    )
    assert (
        client.get("/api/stats").json()["copies"] == 3
    )  # two manual in Main, one imported in Trade


def test_previews_from_old_policy_must_be_regenerated(client, csv_file):
    preview = client.post(
        "/api/imports/preview", files={"file": ("fixture.csv", csv_file, "text/csv")}
    ).json()
    with Session() as db:
        record = db.get(Import, preview["id"])
        record.data = {key: value for key, value in record.data.items() if key != "policy"}
        db.commit()
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409
    assert client.get("/api/stats").json()["copies"] == 0


def test_preserved_manual_copies_keep_mounted_reservations(client, csv_file):
    import_csv(client, csv_file)
    manual = add(client, "p4", 2, "Manual")
    deck = client.post("/api/decks", json={"name": "Protected mounted", "format": "custom"}).json()
    deck = client.put(
        f"/api/decks/{deck['id']}",
        json={
            "name": deck["name"],
            "format": "custom",
            "revision": deck["revision"],
            "entries": [{"card_id": "o3", "quantity": 2}],
        },
    ).json()
    mounted = client.post(
        f"/api/decks/{deck['id']}/allocations",
        json={
            "revision": deck["revision"],
            "assemble": True,
            "allocations": [
                {"entry_id": deck["entries"][0]["id"], "item_id": manual["item_id"], "quantity": 2}
            ],
        },
    ).json()
    assert mounted["status"] == "assembled"
    import_csv(client, csv_file)
    fresh = client.get(f"/api/decks/{deck['id']}").json()
    assert (
        fresh["status"] == "assembled" and fresh["allocations"][0]["item_id"] == manual["item_id"]
    )


def test_recover_existing_manual_provenance_respects_historical_csv_scopes():
    items = [
        {"id": 1, "folder": "Main", "quantity": 5},
        {"id": 2, "folder": "Other", "quantity": 3},
        {"id": 3, "folder": "Other", "quantity": 0},
    ]

    def event(i, mode, data):
        return {
            "id": str(i),
            "created_at": f"2026-11-14T10:00:{i:02d}+00:00",
            "mode": mode,
            "data": data,
        }

    def manual(item_id, quantity):
        return {"addition": {"quantity": quantity}, "result": {"item_id": item_id}}

    events = [
        event(1, "manual", manual(1, 4)),
        event(2, "manual", manual(2, 2)),
        event(3, "partial", {"summary": {"folders": ["Main"]}}),
        event(4, "manual", manual(1, 1)),
        event(5, "manual", manual(3, 2)),
    ]
    assert recover_manual_quantities(items, events) == {1: 1, 2: 2, 3: 0}
    assert recover_manual_quantities(items, events + [event(6, "full", {})]) == {}


def test_different_language_requires_explicit_reconciliation_and_never_resurrects(client):
    manual = add(client, quantity=1, folder="extras")
    csv = csv_bytes(["Sol Ring,1,p1,normal,es,near_mint,extras,collection"])
    preview = client.post("/api/imports/preview", files={"file": ("new.csv", csv)}).json()
    assert len(preview["manual_overlaps"]) == 1
    overlap = preview["manual_overlaps"][0]
    assert overlap["item_id"] == manual["item_id"] and overlap["language"] == "en"
    assert overlap["matches"][0]["language"] == "es"
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409
    assert client.get("/api/stats").json()["copies"] == 1
    body = {"id": preview["id"], "manual_reconciliation": {manual["item_id"]: 1}}
    assert client.post("/api/imports/confirm", json=body).status_code == 200
    assert client.post("/api/imports/confirm", json=body).status_code == 200
    assert client.get("/api/stats").json()["copies"] == 1
    with Session() as db:
        old = db.get(CollectionItem, manual["item_id"])
        assert old.quantity == old.manual_quantity == 0
    assert import_csv(client, csv)["manual_overlaps"] == []
    assert client.get("/api/stats").json()["copies"] == 1


def test_different_attributes_can_be_kept_as_real_additional_copies(client):
    manual = add(client, quantity=2, folder="Manual")
    csv = csv_bytes(["Sol Ring,1,p1,foil,es,good,Trade,collection"])
    preview = client.post("/api/imports/preview", files={"file": ("new.csv", csv)}).json()
    result = client.post(
        "/api/imports/confirm",
        json={
            "id": preview["id"],
            "manual_reconciliation": {manual["item_id"]: 0},
        },
    )
    assert result.status_code == 200, result.text
    assert client.get("/api/stats").json()["copies"] == 3


def test_reconciliation_cannot_absorb_more_than_csv_or_touch_outside_partial_scope(client):
    first = add(client, quantity=2, folder="Main")
    second = add(client, quantity=1, folder="Other")
    csv = csv_bytes(["Sol Ring,1,p1,normal,es,near_mint,Main,collection"])
    preview = client.post(
        "/api/imports/preview",
        files={"file": ("new.csv", csv)},
        data={"mode": "partial", "folders": '["Main"]'},
    ).json()
    assert [o["item_id"] for o in preview["manual_overlaps"]] == [first["item_id"]]
    for choices, code in [
        ({first["item_id"]: 2}, 422),
        ({first["item_id"]: -1}, 422),
        ({first["item_id"]: 1, second["item_id"]: 1}, 409),
    ]:
        assert (
            client.post(
                "/api/imports/confirm",
                json={
                    "id": preview["id"],
                    "manual_reconciliation": choices,
                },
            ).status_code
            == code
        )
    result = client.post(
        "/api/imports/confirm",
        json={
            "id": preview["id"],
            "manual_reconciliation": {first["item_id"]: 1},
        },
    )
    assert result.status_code == 200, result.text
    assert client.get("/api/stats").json()["copies"] == 3
    with Session() as db:
        assert db.get(CollectionItem, first["item_id"]).manual_quantity == 1
        assert db.get(CollectionItem, second["item_id"]).manual_quantity == 1
