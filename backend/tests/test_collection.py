from conftest import card_data, import_csv

from backend.database import Session
from backend.services.scryfall import store


def test_grouping_and_unknown_price(client, csv_file):
    import_csv(client, csv_file)
    result = client.get("/api/collection").json()
    assert result["total"] == 3
    ring = next(c for c in result["items"] if c["id"] == "o1")
    assert ring["copies"] == 3 and ring["printings"] == 2
    assert ring["value"] == 4 and ring["unpriced"] == 1
    assert client.get("/api/stats").json()["unpriced"] == 5
    assert len(client.get("/api/cards/o1").json()["copies"]) == 2


def test_same_copy_filters(client, csv_file):
    import_csv(client, csv_file)
    assert client.get("/api/collection?set=cmm&finish=foil").json()["total"] == 0
    result = client.get("/api/collection?set=mrd&finish=foil&language=es").json()
    assert result["total"] == 1
    assert result["items"][0]["matched"] == 1 and result["items"][0]["copies"] == 3
    assert client.get("/api/collection?folder=Main&language=es").json()["total"] == 0


def test_color_identity_modes(client, csv_file):
    import_csv(client, csv_file)
    assert client.get("/api/collection?colors=G&color_mode=subset").json()["total"] == 2
    assert client.get("/api/collection?colors=G&color_mode=exact").json()["total"] == 1
    assert client.get("/api/collection?colors=WU&color_mode=all").json()["items"][0]["id"] == "o3"
    assert client.get("/api/collection?colors=WC&color_mode=any").json()["total"] == 2
    assert client.get("/api/collection?colors=C&color_mode=exact").json()["items"][0]["id"] == "o1"


def test_combined_filters(client, csv_file):
    import_csv(client, csv_file)
    assert (
        client.get(
            "/api/collection?type=Creature&subtype=Elf&copies_min=4&mana_max=1&format=commander"
        ).json()["total"]
        == 1
    )
    assert client.get("/api/collection?oracle=COLORLESS&q=ring").json()["total"] == 1
    assert client.get("/api/collection?format=vintage&legality=restricted").json()["total"] == 3
    assert client.get("/api/collection?format=modern").json()["total"] == 0
    assert client.get("/api/collection?unknown=exclude").json()["total"] == 2
    assert client.get("/api/collection?unknown=only").json()["total"] == 2


def test_stable_pagination_sort(client, csv_file):
    import_csv(client, csv_file)
    first = client.get("/api/collection?sort=copies&page_size=1").json()
    second = client.get("/api/collection?sort=copies&page_size=1&page=2").json()
    assert first["items"][0]["id"] == "o2"
    assert second["items"][0]["id"] == "o1"
    assert client.get("/api/collection?sort=price_asc").json()["items"][-1]["id"] == "o2"
    assert client.get("/api/collection?price_min=3&unknown=exclude").json()["total"] == 0
    assert client.get("/api/collection?value_min=3").json()["total"] == 1
    assert client.get("/api/collection?page_size=101").status_code == 422


def test_double_faced_card(client):
    with Session() as db:
        store(
            db,
            card_data(
                "dfc",
                "double",
                "Day // Night",
                card_faces=[
                    {
                        "name": "Day",
                        "type_line": "Creature — Human",
                        "colors": ["W"],
                        "oracle_text": "First face",
                        "image_uris": {"normal": "https://example.test/front.jpg"},
                    },
                    {
                        "name": "Night",
                        "type_line": "Creature — Werewolf",
                        "colors": ["R"],
                        "oracle_text": "Transform moon",
                        "image_uris": {"normal": "https://example.test/back.jpg"},
                    },
                ],
                image_uris={},
                oracle_text="",
            ),
        )
        db.commit()
    from conftest import csv_bytes

    import_csv(client, csv_bytes(["Day // Night,1,dfc,normal,en,NM,Main,collection"]))
    result = client.get("/api/collection?oracle=MOON&subtype=Werewolf").json()
    assert result["total"] == 1
    assert result["items"][0]["image"].endswith("front.jpg")
    assert len(client.get("/api/cards/double").json()["card_faces"]) == 2


def test_refresh_failure_does_not_change_inventory(client, csv_file, monkeypatch):
    import_csv(client, csv_file)
    from unittest.mock import AsyncMock

    from backend.services.scryfall import scryfall

    monkeypatch.setattr(scryfall, "request", AsyncMock(side_effect=ValueError("offline")))
    assert client.post("/api/scryfall/refresh").json()["errors"]
    assert client.get("/api/stats").json()["copies"] == 8
    assert client.get("/api/health").json()["status"] == "ok"


def test_options_come_from_owned_data(client, csv_file):
    import_csv(client, csv_file)
    options = client.get("/api/filters/options").json()
    assert "Elf" in options["subtypes"] and "commander" in options["formats"]


def test_color_and_identity_are_independent(client):
    from conftest import csv_bytes

    with Session() as db:
        store(
            db,
            card_data("devoid", "devoid-oracle", "Devoid fixture", colors=[], color_identity=["B"]),
        )
        db.commit()
    import_csv(client, csv_bytes(["Devoid fixture,1,devoid,normal,en,NM,Main,collection"]))
    assert (
        client.get("/api/collection?colors=C&color_mode=exact&color_field=colors").json()["total"]
        == 1
    )
    assert (
        client.get("/api/collection?colors=C&color_mode=exact&color_field=color_identity").json()[
            "total"
        ]
        == 0
    )
    assert client.get("/api/collection?colors=WUBRG&color_mode=subset").json()["total"] == 1


def test_refresh_success_preserves_personal_data(client, csv_file, monkeypatch):
    from unittest.mock import AsyncMock

    from sqlalchemy import select

    from backend.models import Printing
    from backend.services.scryfall import scryfall

    import_csv(client, csv_file)
    with Session() as db:
        data = {
            p.id: dict(p.data, prices={"eur": "5.00", "eur_foil": None})
            for p in db.scalars(select(Printing))
        }
    monkeypatch.setattr(
        scryfall,
        "request",
        AsyncMock(
            side_effect=lambda path, *, identifiers, client: {
                "data": [data[item["id"]] for item in identifiers]
            }
        ),
    )
    result = client.post("/api/scryfall/refresh").json()
    assert result["updated"] == 4 and result["errors"] == []
    assert client.get("/api/stats").json()["copies"] == 8
    details = client.get("/api/cards/o1").json()
    assert details["id"] == "o1"
    assert {c["folder"] for c in details["copies"]} == {"Main", "Trade"}
    assert client.get("/api/stats").json()["value"] == 35


def test_entries_without_oracle_are_never_grouped_by_name(client):
    from conftest import csv_bytes

    with Session() as db:
        for id in ["token1", "token2"]:
            data = card_data(id, name="Same token name")
            del data["oracle_id"]
            store(db, data)
        db.commit()
    import_csv(
        client,
        csv_bytes(
            [
                "Same token name,1,token1,normal,en,NM,Main,collection",
                "Same token name,1,token2,normal,en,NM,Main,collection",
            ]
        ),
    )
    assert client.get("/api/collection").json()["total"] == 2
