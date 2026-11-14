import json
from unittest.mock import AsyncMock

import pytest
from conftest import csv_bytes, import_csv

from backend.services.manabox import parse_csv
from backend.services.scryfall import scryfall


@pytest.mark.parametrize("quantity", ["0", "-1", "1.5", "abc", "1000001"])
def test_bad_quantities(quantity):
    parsed = parse_csv(csv_bytes([f"Sol Ring,{quantity},p1,normal,en,NM,Main,collection"]))
    assert len(parsed["errors"]) == 1
    assert not parsed["rows"]


def test_delimiter_bom_mapping():
    parsed = parse_csv(
        "\ufeffNombre;Cantidad;Código de expansión;Número de colección\nAnillo solar;2;CMM;1".encode()
    )
    assert parsed["rows"][0]["set_code"] == "cmm"
    assert parsed["rows"][0]["quantity"] == 2
    assert parse_csv(b"Card,Q\nSol Ring,2", {"quantity": "Q"})["rows"][0]["quantity"] == 2


def test_empty_and_missing_quantity():
    with pytest.raises(ValueError):
        parse_csv(b"")
    with pytest.raises(ValueError):
        parse_csv(b"Name\nSol Ring")


def test_initial_repeat_and_persistence(client, csv_file):
    preview = import_csv(client, csv_file)
    assert preview["new_copies"] == 8
    assert client.get("/api/stats").json()["copies"] == 8
    preview2 = import_csv(client, csv_file)
    assert preview2["new_copies"] == preview2["removed_copies"] == 0
    assert client.get("/api/stats").json()["copies"] == 8
    # Same confirmation token is idempotent too.
    assert client.post("/api/imports/confirm", json={"id": preview2["id"]}).status_code == 200
    assert client.get("/api/stats").json()["copies"] == 8
    from backend.database import Session
    from backend.services.imports import inventory

    with Session() as db:
        assert sum(i["quantity"] for i in inventory(db)) == 8


def test_partial_preserves_other_folders(client, csv_file):
    import_csv(client, csv_file)
    import_csv(
        client,
        csv_bytes(["Sol Ring,3,p1,normal,en,near_mint,Main,collection"]),
        "partial",
    )
    assert client.get("/api/stats").json()["copies"] == 4
    assert client.get("/api/collection?folder=Trade").json()["total"] == 1


def test_full_removes_missing_rows(client, csv_file):
    import_csv(client, csv_file)
    preview = import_csv(client, csv_bytes(["Sol Ring,1,p1,normal,en,near_mint,Main,collection"]))
    assert preview["removed_copies"] == 7
    assert client.get("/api/stats").json()["copies"] == 1


def test_stale_preview(client, csv_file):
    first = client.post("/api/imports/preview", files={"file": ("a.csv", csv_file)}).json()
    import_csv(client, csv_bytes(["Sol Ring,1,p1,normal,en,NM,Main,collection"]))
    assert client.post("/api/imports/confirm", json={"id": first["id"]}).status_code == 409


def test_errors_block_confirmation_and_preserve_inventory(client, csv_file):
    import_csv(client, csv_file)
    preview = client.post(
        "/api/imports/preview",
        files={
            "file": (
                "bad.csv",
                csv_bytes(["Sol Ring,-2,p1,normal,en,NM,Main,collection"]),
            )
        },
    ).json()
    assert preview["can_confirm"] is False
    assert client.post("/api/imports/confirm", json={"id": preview["id"]}).status_code == 409
    assert client.get("/api/stats").json()["copies"] == 8


def test_offline_unresolved(client, monkeypatch):
    monkeypatch.setattr(scryfall, "request", AsyncMock(side_effect=ValueError("Sin conexión")))
    preview = client.post(
        "/api/imports/preview",
        files={
            "file": (
                "a.csv",
                csv_bytes(["Unknown,1,unknown,normal,en,NM,Main,collection"]),
            )
        },
    ).json()
    assert len(preview["unresolved"]) == 1
    assert not preview["can_confirm"]


def test_lists_require_explicit_decision(client):
    content = csv_bytes(["Sol Ring,1,p1,normal,en,NM,Wishlist,list"])
    p = client.post("/api/imports/preview", files={"file": ("a.csv", content)}).json()
    assert p["recognized_copies"] == 0 and len(p["excluded"]) == 1
    import_csv(client, content, include_lists="true")
    assert client.get("/api/stats").json()["copies"] == 1


def test_backup_and_aggregated_duplicates(client):
    from backend.database import DATA

    p = import_csv(client, csv_bytes(["Sol Ring,1,p1,normal,en,NM,Main,collection"] * 2))
    assert (DATA / "backups" / (p["id"] + ".db")).exists()
    assert client.get("/api/stats").json()["copies"] == 2


def test_set_and_collector_resolution_uses_cache(client, monkeypatch):
    request = AsyncMock(side_effect=ValueError("must not call API"))
    monkeypatch.setattr(scryfall, "request", request)
    import_csv(client, b"Name,Quantity,Set code,Collector number\nSol Ring,2,cmm,1")
    request.assert_not_called()


def test_empty_partial_scope_needs_explicit_confirmation(client, csv_file):
    import_csv(client, csv_file)
    p = client.post(
        "/api/imports/preview",
        files={"file": ("empty.csv", b"Name,Quantity,Scryfall ID\n")},
        data={"mode": "partial", "folders": json.dumps(["Trade"])},
    ).json()
    assert p["can_confirm"]
    assert client.post("/api/imports/confirm", json={"id": p["id"]}).status_code == 409
    assert (
        client.post(
            "/api/imports/confirm", json={"id": p["id"], "allow_empty_scope": True}
        ).status_code
        == 200
    )
    assert client.get("/api/stats").json()["copies"] == 7
