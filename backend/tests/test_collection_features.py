from conftest import card_data, csv_bytes, import_csv

from backend.database import Session
from backend.services.scryfall import store


def test_jeskai_commander_can_find_plural_plains_and_add_repeated_unowned_basics(client):
    from backend.services.card_filters import basic_aliases

    with Session() as db:
        for id, name, line, colors in [
            (
                "kilo-fixture",
                "Kilo Fixture",
                "Legendary Artifact Creature — Robot",
                ["W", "U", "R"],
            ),
            ("plains-fixture", "Plains", "Basic Land — Plains", ["W"]),
            ("snow-plains-fixture", "Snow-Covered Plains", "Basic Snow Land — Plains", ["W"]),
            ("forest-fixture", "Forest", "Basic Land — Forest", ["G"]),
        ]:
            data = card_data(id + "-p", id, name, type_line=line, colors=colors)
            if "Basic" in line:
                data["colors"] = []
            store(db, data)
        db.commit()
    deck = client.post("/api/decks", json={"name": "Kilo regression", "format": "commander"}).json()
    result = client.put(
        f"/api/decks/{deck['id']}",
        json={
            "name": deck["name"],
            "format": "commander",
            "revision": deck["revision"],
            "entries": [{"card_id": "kilo-fixture", "zone": "commander", "quantity": 1}],
        },
    )
    assert result.status_code == 200
    deck = result.json()
    for source in ["collection", "catalog"]:
        for q in ["Llanura", "Llanuras", "LLANURAS", "Plains"]:
            result = client.get(
                f"/api/decks/{deck['id']}/catalog",
                params={"source": source, "q": q, "available": True},
            ).json()
            assert {card["name"] for card in result["items"]} == {"Plains", "Snow-Covered Plains"}
            assert all(card["is_basic"] and card["copy_limit"] is None for card in result["items"])
        assert (
            client.get(
                f"/api/decks/{deck['id']}/catalog", params={"source": source, "q": "Bosques"}
            ).json()["total"]
            == 0
        )
    result = client.put(
        f"/api/decks/{deck['id']}",
        json={
            "name": deck["name"],
            "format": "commander",
            "revision": deck["revision"],
            "entries": [
                {"card_id": "kilo-fixture", "zone": "commander", "quantity": 1},
                {"card_id": "plains-fixture", "zone": "main", "quantity": 30},
            ],
        },
    )
    assert result.status_code == 200
    assert not any(
        error["code"] in {"identity", "copies"} for error in result.json()["validation"]["errors"]
    )
    assert basic_aliases("Montañas", exact=True) == ["Mountain", "Snow-Covered Mountain"]
    assert basic_aliases("Llanuras nevadas", exact=True) == ["Snow-Covered Plains"]
    assert client.get("/api/stats").json()["copies"] == 0


def test_spanish_basic_land_queries_work_without_stock_and_respect_identity(client, csv_file):
    import_csv(client, csv_file)
    with Session() as db:
        for id, name, colors in [
            ("mountain", "Mountain", ["R"]),
            ("snow", "Snow-Covered Mountain", ["R"]),
            ("forest", "Forest", ["G"]),
        ]:
            store(
                db,
                card_data(
                    id + "-p",
                    id,
                    name,
                    type_line="Basic Land — Mountain" if colors == ["R"] else "Basic Land — Forest",
                    colors=colors,
                ),
            )
        store(
            db,
            card_data(
                "leader-p",
                "leader",
                "UR Leader",
                type_line="Legendary Creature — Human",
                colors=["U", "R"],
            ),
        )
        db.commit()
    deck = client.post("/api/decks", json={"name": "Basics search", "format": "commander"}).json()
    client.put(
        f"/api/decks/{deck['id']}",
        json={
            "name": deck["name"],
            "format": "commander",
            "revision": deck["revision"],
            "entries": [{"card_id": "leader", "zone": "commander", "quantity": 1}],
        },
    )
    for source in ["collection", "catalog"]:
        for q in ["Montaña", "montana", "Monta"]:
            result = client.get(
                f"/api/decks/{deck['id']}/catalog",
                params={"source": source, "q": q, "available": True},
            ).json()
            assert {c["name"] for c in result["items"]} == {"Mountain", "Snow-Covered Mountain"}
        assert (
            client.get(
                f"/api/decks/{deck['id']}/catalog", params={"source": source, "q": "Bosque"}
            ).json()["total"]
            == 0
        )
    assert (
        client.get(
            f"/api/decks/{deck['id']}/catalog", params={"q": "Montaña", "zone": "commander"}
        ).json()["total"]
        == 0
    )


def test_spanish_basic_query_translates_explicit_external_search(client, monkeypatch):
    from unittest.mock import AsyncMock

    from backend.services.scryfall import scryfall

    request = AsyncMock(
        return_value={
            "data": [
                card_data("m-p", "m-c", "Mountain", type_line="Basic Land — Mountain", colors=["R"])
            ],
            "has_more": False,
        }
    )
    monkeypatch.setattr(scryfall, "request", request)
    deck = client.post("/api/decks", json={"name": "Search", "format": "custom"}).json()
    result = client.get(
        f"/api/decks/{deck['id']}/catalog",
        params={"source": "catalog", "online": True, "q": "Montaña"},
    ).json()
    assert result["items"][0]["name"] == "Mountain"
    assert '!"Mountain"' in request.call_args.args[1]["q"]


def test_creature_ranges_handle_negative_variable_and_same_face_values(client):
    data = [
        card_data(
            "normal",
            "normal",
            "Numeric Creature",
            type_line="Creature — Elf",
            power="2",
            toughness="3",
        ),
        card_data(
            "negative",
            "negative",
            "Negative Creature",
            type_line="Creature — Elemental",
            power="-1",
            toughness="2",
        ),
        card_data(
            "star",
            "star",
            "Variable Creature",
            type_line="Creature — Ooze",
            power="*",
            toughness="5",
        ),
        card_data(
            "split",
            "split",
            "Changing Creature",
            type_line="Creature — Human // Creature — Beast",
            card_faces=[
                {"name": "Front", "type_line": "Creature — Human", "power": "2", "toughness": "1"},
                {"name": "Back", "type_line": "Creature — Beast", "power": "1", "toughness": "5"},
            ],
        ),
    ]
    with Session() as db:
        for card in data:
            store(db, card)
        db.commit()
    import_csv(
        client, csv_bytes([f"{c['name']},1,{c['id']},normal,en,NM,Main,collection" for c in data])
    )
    assert [
        c["id"] for c in client.get("/api/collection?power_min=2&toughness_min=3").json()["items"]
    ] == ["normal"]
    assert [
        c["id"] for c in client.get("/api/collection?power_min=-1&power_max=-1").json()["items"]
    ] == ["negative"]
    assert client.get("/api/collection?power_min=0&power_max=0").json()["total"] == 0
    assert client.get("/api/collection?power_min=2&toughness_min=5").json()["total"] == 0
    assert [
        c["id"] for c in client.get("/api/collection?power_min=1&toughness_min=5").json()["items"]
    ] == ["split"]
    assert client.get("/api/collection?power_min=3&power_max=1").status_code == 422
    d = client.post("/api/decks", json={"name": "Ranges", "format": "custom"}).json()
    result = client.get(
        f"/api/decks/{d['id']}/catalog?source=catalog&power_min=2&toughness_min=3"
    ).json()
    assert [c["card_id"] for c in result["items"]] == ["normal"]


def test_treatment_filters_match_the_same_owned_printing_and_finish(client, csv_file):
    with Session() as db:
        store(db, card_data(border_color="borderless", finishes=["nonfoil", "foil"]))
        store(
            db,
            card_data(
                "p2", set_code="mrd", frame_effects=["extendedart", "showcase"], full_art=True
            ),
        )
        store(db, card_data("p3", "o2", "Elvish Mystic", frame="1997"))
        db.commit()
    import_csv(client, csv_file)
    assert client.get("/api/collection?treatment=borderless").json()["items"][0]["matched"] == 2
    assert client.get("/api/collection?treatment=extendedart&finish=nonfoil").json()["total"] == 0
    assert (
        client.get("/api/collection?treatment=extendedart&finish=foil").json()["items"][0][
            "matched"
        ]
        == 1
    )
    assert client.get("/api/collection?treatment=full_art").json()["total"] == 1
    assert client.get("/api/collection?treatment=retro").json()["items"][0]["id"] == "o2"
    d = client.post("/api/decks", json={"name": "Treatments", "format": "custom"}).json()
    assert (
        client.get(
            f"/api/decks/{d['id']}/catalog?source=catalog&treatment=extendedart&set=cmm"
        ).json()["total"]
        == 0
    )
    assert (
        client.get(
            f"/api/decks/{d['id']}/catalog?source=catalog&treatment=extendedart&set=mrd"
        ).json()["total"]
        == 1
    )


def test_preferred_printing_is_owned_persistent_and_shared_with_favorites(client, csv_file):
    with Session() as db:
        store(db, card_data(image_uris={"normal": "https://example.test/first.jpg"}))
        store(
            db,
            card_data(
                "p2", set_code="mrd", image_uris={"normal": "https://example.test/preferred.jpg"}
            ),
        )
        db.commit()
    import_csv(client, csv_file)
    path = "/api/cards/o1/preferred-printing"
    assert client.post(path, json={"printing_id": "p3"}).status_code == 422
    assert client.post(path, json={"printing_id": "p2"}).status_code == 200
    client.post("/api/cards/o1/favorite", json={"favorite": True})
    assert client.get("/api/collection?q=Sol").json()["items"][0]["image"].endswith("preferred.jpg")
    assert client.get("/api/favorites").json()["items"][0]["image"].endswith("preferred.jpg")
    import_csv(client, csv_file)
    assert client.get("/api/cards/o1").json()["preferred_printing_id"] == "p2"
    import_csv(client, csv_bytes(["Sol Ring,1,p1,normal,en,NM,Main,collection"]))
    assert client.get("/api/cards/o1").json()["preferred_printing_id"] is None
    assert client.get("/api/collection").json()["items"][0]["image"].endswith("first.jpg")
    import_csv(client, csv_file)
    assert client.get("/api/cards/o1").json()["preferred_printing_id"] == "p2"
    assert client.post(path, json={"printing_id": None}).status_code == 200


def test_card_details_list_virtual_deck_zones_without_inventing_assignments(client, csv_file):
    import_csv(client, csv_file)
    d = client.post("/api/decks", json={"name": "Usage fixture", "format": "custom"}).json()
    body = {k: d[k] for k in ("name", "format", "description", "revision", "cover_id", "settings")}
    client.put(
        f"/api/decks/{d['id']}",
        json={
            **body,
            "entries": [
                {"card_id": "o1", "quantity": 2, "zone": "main"},
                {"card_id": "o1", "quantity": 3, "zone": "maybe"},
            ],
        },
    )
    usage = client.get("/api/cards/o1").json()["decks"]
    assert len(usage) == 2 and {r["zone"] for r in usage} == {"main", "maybe"}
    assert all(r["id"] == d["id"] and r["assigned"] == 0 for r in usage)
    assert client.get("/api/cards/o2").json()["decks"] == []


def test_basic_lands_bypass_virtual_stock_filters_but_nonbasics_do_not(client, csv_file):
    import_csv(client, csv_file)
    with Session() as db:
        store(
            db,
            card_data(
                "basic-p",
                "basic-c",
                "Snow Fixture",
                type_line="Basic Snow Land — Island",
                colors=["U"],
            ),
        )
        store(
            db,
            card_data(
                "nonbasic-p",
                "nonbasic-c",
                "Nonbasic Fixture",
                type_line="Land — Island",
                colors=["U"],
            ),
        )
        db.commit()
    d = client.post("/api/decks", json={"name": "Lands", "format": "custom"}).json()
    for source in ("collection", "catalog"):
        result = client.get(f"/api/decks/{d['id']}/catalog?source={source}&available=true").json()
        ids = {c["card_id"] for c in result["items"]}
        assert "basic-c" in ids and "nonbasic-c" not in ids
        basic = next(c for c in result["items"] if c["card_id"] == "basic-c")
        assert basic["is_basic"] and basic["stock"]["owned"] == 0
    body = {k: d[k] for k in ("name", "format", "description", "revision", "cover_id", "settings")}
    saved = client.put(
        f"/api/decks/{d['id']}", json={**body, "entries": [{"card_id": "basic-c", "quantity": 40}]}
    ).json()
    assert saved["main_count"] == 40
    assert saved["collection_complete"] and saved["availability_percent"] == 100
    assert saved["analysis"]["missing"] == 0 and saved["analysis"]["basic_missing"] == 40
    assert saved["owned_count"] == 0 and saved["stored_status"] == "draft"
    assert not any(e["code"] == "copies" for e in saved["validation"]["errors"])
    assert client.get("/api/stats").json()["copies"] == 8
    assert client.get("/api/collection?q=Snow").json()["total"] == 0
    assembled = client.post(
        f"/api/decks/{d['id']}/allocations",
        json={"revision": saved["revision"], "assemble": True, "allocations": []},
    )
    assert assembled.status_code == 200, assembled.text
    assert assembled.json()["status"] == "assembled"
    assert assembled.json()["complete_allocation"] and not assembled.json()["allocations"]
    assert client.get("/api/stats").json()["copies"] == 8


def test_only_basic_shortages_are_complete_but_unowned_nonbasic_land_still_blocks(client, csv_file):
    import_csv(client, csv_file)
    with Session() as db:
        store(
            db,
            card_data(
                "basic-p",
                "basic",
                "Basic Fixture",
                type_line="Basic Snow Land — Island",
                price="1.00",
            ),
        )
        store(
            db,
            card_data(
                "land-p", "nonbasic", "Nonbasic Fixture", type_line="Land — Island", price="3.00"
            ),
        )
        db.commit()
    d = client.post("/api/decks", json={"name": "Complete fixture", "format": "custom"}).json()
    entries = [
        {"card_id": "o1", "zone": "main", "quantity": 2},
        {"card_id": "basic", "zone": "main", "quantity": 40},
        {"card_id": "nonbasic", "zone": "maybe", "quantity": 2},
    ]
    saved = client.put(
        f"/api/decks/{d['id']}",
        json={"name": d["name"], "format": "custom", "revision": d["revision"], "entries": entries},
    ).json()
    assert saved["collection_complete"] and saved["availability_percent"] == 100
    assert saved["analysis"]["missing"] == 0 and saved["analysis"]["missing_value"] == 0
    assert not saved["complete_allocation"] and saved["status"] == "draft"
    assert client.get("/api/decks").json()["items"][0]["collection_complete"]
    entries[-1] = {"card_id": "nonbasic", "zone": "side", "quantity": 1}
    saved = client.put(
        f"/api/decks/{d['id']}",
        json={
            "name": d["name"],
            "format": "custom",
            "revision": saved["revision"],
            "entries": entries,
        },
    ).json()
    assert not saved["collection_complete"] and saved["availability_percent"] < 100
    assert saved["analysis"]["missing"] == 1 and saved["analysis"]["missing_value"] == 3
    assert client.get("/api/stats").json()["copies"] == 8


def test_empty_and_maybeboard_only_lists_are_not_complete(client):
    d = client.post("/api/decks", json={"name": "Empty fixture", "format": "custom"}).json()
    assert not d["collection_complete"] and d["availability_percent"] == 0
    saved = client.put(
        f"/api/decks/{d['id']}",
        json={
            "name": d["name"],
            "format": "custom",
            "revision": d["revision"],
            "entries": [{"card_id": "o1", "zone": "maybe", "quantity": 1}],
        },
    ).json()
    assert not saved["collection_complete"] and saved["availability_percent"] == 0
