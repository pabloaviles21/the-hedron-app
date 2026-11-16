import os
import tempfile
from pathlib import Path

test_root = Path(__file__).resolve().parents[2] / "data" / "tests"
test_root.mkdir(parents=True, exist_ok=True)
os.environ["MTG_DATA_DIR"] = tempfile.mkdtemp(prefix="run-", dir=test_root)
import pytest
from fastapi.testclient import TestClient

from backend.database import Base, Session, engine
from backend.main import app
from backend.services.scryfall import store


def card_data(
    id="p1",
    oracle="o1",
    name="Sol Ring",
    set_code="cmm",
    colors=None,
    price="2.00",
    foil="3.00",
    **extra,
):
    return {
        "id": id,
        "oracle_id": oracle,
        "name": name,
        "cmc": 1,
        "type_line": "Artifact",
        "oracle_text": "Add two colorless mana.",
        "colors": colors or [],
        "color_identity": colors or [],
        "set": set_code,
        "set_name": set_code.upper(),
        "collector_number": "1",
        "rarity": "uncommon",
        "image_uris": {"normal": "https://cards.scryfall.io/normal/test.jpg"},
        "prices": {"eur": price, "eur_foil": foil},
        "legalities": {
            "commander": "legal",
            "modern": "not_legal",
            "vintage": "restricted",
        },
        "scryfall_uri": "https://scryfall.com/card/test",
        **extra,
    }


@pytest.fixture
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with Session() as db:
        for data in [
            card_data(),
            card_data("p2", set_code="mrd", price="4.00", foil=None),
            card_data(
                "p3",
                "o2",
                "Elvish Mystic",
                colors=["G"],
                price=None,
                foil=None,
                type_line="Creature — Elf Druid",
            ),
            card_data(
                "p4",
                "o3",
                "Azorius Charm",
                colors=["W", "U"],
                price="1.00",
                type_line="Instant",
            ),
        ]:
            store(db, data)
        db.commit()
    # Lifespan also exercises the first Alembic revision; pre-created fixture tables
    # use a TestClient without lifespan and migrations have a separate integration test.
    yield TestClient(app, raise_server_exceptions=True)


def csv_bytes(rows):
    return (
        "Name,Quantity,Scryfall ID,Foil,Language,Condition,Binder Name,Binder Type\n"
        + "\n".join(rows)
    ).encode()


@pytest.fixture
def csv_file():
    return csv_bytes(
        [
            "Sol Ring,2,p1,normal,en,near_mint,Main,collection",
            "Sol Ring,1,p2,foil,es,good,Trade,collection",
            "Elvish Mystic,4,p3,normal,en,near_mint,Main,collection",
            "Azorius Charm,1,p4,normal,en,near_mint,Main,collection",
        ]
    )


def import_csv(client, content, mode="full", **extra):
    preview = client.post(
        "/api/imports/preview",
        files={"file": ("test-fixture.csv", content, "text/csv")},
        data={"mode": mode, **extra},
    )
    assert preview.status_code == 200, preview.text
    result = client.post(
        "/api/imports/confirm",
        json={
            "id": preview.json()["id"],
            "manual_reconciliation": {
                o["item_id"]: 0 for o in preview.json().get("manual_overlaps", [])
            },
        },
    )
    assert result.status_code == 200, result.text
    return preview.json()
