from unittest.mock import AsyncMock

from conftest import card_data, csv_bytes, import_csv

from backend.services.deck_imports import parse_list
from backend.services.deck_rules import commander_pair, copy_limit, validate
from backend.services.scryfall import scryfall


def create(client, format="custom", name="Mazo de prueba"):
    result = client.post("/api/decks", json={"name": name, "format": format})
    assert result.status_code == 200, result.text
    return result.json()


def save(client, deck, entries, **extra):
    body = {
        k: deck[k] for k in ("name", "format", "description", "cover_id", "revision", "settings")
    }
    body.update(status=deck["stored_status"], entries=entries, **extra)
    result = client.put("/api/decks/" + deck["id"], json=body)
    assert result.status_code == 200, result.text
    return result.json()


def entry(card="o1", qty=1, zone="main", printing=None):
    return {"card_id": card, "quantity": qty, "zone": zone, "printing_id": printing, "category": ""}


def test_create_save_duplicate_archive_delete_and_revision(client, csv_file):
    import_csv(client, csv_file)
    d = create(client)
    d = save(client, d, [entry(qty=2), entry("o2", 3, "maybe")])
    assert d["main_count"] == 2 and d["analysis"]["count"] == 2
    stale = client.put(
        "/api/decks/" + d["id"],
        json={
            **{k: d[k] for k in ("name", "format", "description", "cover_id", "settings")},
            "status": "draft",
            "revision": 1,
            "entries": [],
        },
    )
    assert stale.status_code == 409
    duplicate = client.post(
        f"/api/decks/{d['id']}/actions?revision={d['revision']}", json={"action": "duplicate"}
    ).json()
    assert (
        duplicate["id"] != d["id"]
        and len(duplicate["entries"]) == 2
        and not duplicate["allocations"]
    )
    archived = client.post(
        f"/api/decks/{d['id']}/actions?revision={d['revision']}", json={"action": "archive"}
    ).json()
    assert archived["archived"]
    assert client.get("/api/decks?archived=true").json()["total"] == 1
    assert client.delete(f"/api/decks/{d['id']}?revision={archived['revision']}").status_code == 200
    assert client.get("/api/decks/" + d["id"]).status_code == 404


def test_maybeboard_replacement_survives_reload_duplicate_and_snapshot(client, csv_file):
    import_csv(client, csv_file)
    d = save(
        client,
        create(client),
        [entry(qty=2), {**entry("o2", 1, "maybe"), "replacement_card_id": "o1"}],
    )

    def proposed(deck):
        return next(e for e in deck["entries"] if e["zone"] == "maybe")["replacement_card_id"]

    assert proposed(client.get(f"/api/decks/{d['id']}").json()) == "o1"
    assert d["main_count"] == 2 and not d["allocations"]
    version = client.post(
        f"/api/decks/{d['id']}/versions",
        json={"name": "Cambio propuesto", "revision": d["revision"]},
    ).json()
    duplicate = client.post(
        f"/api/decks/{d['id']}/actions?revision={d['revision']}", json={"action": "duplicate"}
    ).json()
    assert proposed(duplicate) == "o1"
    d = save(client, d, [entry(qty=2), entry("o2", 1, "maybe")])
    assert proposed(d) is None
    restored = client.post(
        f"/api/decks/{d['id']}/versions/{version['id']}/restore",
        json={"revision": d["revision"], "name": "Restaurar"},
    ).json()
    assert proposed(restored) == "o1"
    assert client.get("/api/stats").json()["copies"] == 8


def test_removed_targets_and_moves_clear_maybeboard_replacements(client):
    proposal = {**entry("o2", 1, "maybe"), "replacement_card_id": "o1"}
    d = save(client, create(client), [entry(), proposal])
    d = save(client, d, [proposal])
    assert d["entries"][0]["replacement_card_id"] is None
    d = save(client, d, [entry(), {**proposal, "zone": "side"}])
    assert all(e["replacement_card_id"] is None for e in d["entries"])
    d = save(client, d, [entry(), {**proposal, "replacement_card_id": "o2"}])
    assert all(e["replacement_card_id"] is None for e in d["entries"])


def test_virtual_lists_do_not_reserve_and_cannot_be_marked_assembled(client, csv_file):
    import_csv(client, csv_file)
    for _ in range(2):
        d = save(client, create(client), [entry(qty=3)])
        assert d["entries"][0]["stock"]["free"] == 3 and not d["allocations"]
    body = {k: d[k] for k in ("name", "format", "description", "revision", "settings", "cover_id")}
    assert (
        client.put(
            "/api/decks/" + d["id"], json={**body, "status": "assembled", "entries": [entry(qty=3)]}
        ).status_code
        == 409
    )


def test_assignment_is_atomic_and_inventory_quantities_unchanged(client, csv_file):
    import_csv(client, csv_file)
    first = save(client, create(client), [entry(qty=2)])
    options = client.get("/api/decks/" + first["id"] + "/inventory").json()
    item = next(o for o in options if o["quantity"] == 2)
    body = {
        "revision": first["revision"],
        "assemble": True,
        "allocations": [
            {"entry_id": first["entries"][0]["id"], "item_id": item["item_id"], "quantity": 2}
        ],
    }
    mounted = client.post("/api/decks/" + first["id"] + "/allocations", json=body)
    assert mounted.status_code == 200, mounted.text
    assert mounted.json()["status"] == "assembled"
    second = save(client, create(client), [entry(qty=2)])
    stock = second["entries"][0]["stock"]
    assert stock["owned"] == 3 and stock["assigned_other"] == 2 and stock["available"] == 1
    blocked = client.post(
        "/api/decks/" + second["id"] + "/allocations",
        json={
            "revision": second["revision"],
            "assemble": True,
            "allocations": [
                {"entry_id": second["entries"][0]["id"], "item_id": item["item_id"], "quantity": 1}
            ],
        },
    )
    assert blocked.status_code == 409
    assert not client.get("/api/decks/" + second["id"]).json()["allocations"]
    assert client.get("/api/stats").json()["copies"] == 8


def test_assembly_ignores_basic_reservations_but_requires_every_nonbasic(client, csv_file):
    from backend.database import Session
    from backend.services.scryfall import store

    import_csv(client, csv_file)
    with Session() as db:
        store(db, card_data("basic-p", "basic", "Plains", type_line="Basic Land — Plains"))
        store(db, card_data("land-p", "land", "Nonbasic", type_line="Land — Plains"))
        db.commit()
    d = save(client, create(client), [entry(qty=2), entry("basic", 30), entry("o2", 10, "maybe")])
    item = next(
        o for o in client.get(f"/api/decks/{d['id']}/inventory").json() if o["quantity"] == 2
    )
    missing = client.post(
        f"/api/decks/{d['id']}/allocations",
        json={"revision": d["revision"], "assemble": True, "allocations": []},
    )
    assert missing.status_code == 409
    mounted = client.post(
        f"/api/decks/{d['id']}/allocations",
        json={
            "revision": d["revision"],
            "assemble": True,
            "allocations": [
                {
                    "entry_id": next(e["id"] for e in d["entries"] if e["card_id"] == "o1"),
                    "item_id": item["item_id"],
                    "quantity": 2,
                }
            ],
        },
    )
    assert mounted.status_code == 200, mounted.text
    mounted = mounted.json()
    assert mounted["status"] == "assembled" and mounted["complete_allocation"]
    changed = save(client, mounted, [entry(qty=2), entry("basic", 30), entry("land")])
    assert changed["physical_conflict"] and not changed["complete_allocation"]
    assert client.get("/api/stats").json()["copies"] == 8


def test_manabox_reimport_preserves_ids_and_flags_removed_allocations(client, csv_file):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry(qty=2)])
    item = next(
        o for o in client.get("/api/decks/" + d["id"] + "/inventory").json() if o["quantity"] == 2
    )
    client.post(
        "/api/decks/" + d["id"] + "/allocations",
        json={
            "revision": d["revision"],
            "assemble": True,
            "allocations": [
                {"entry_id": d["entries"][0]["id"], "item_id": item["item_id"], "quantity": 2}
            ],
        },
    ).json()
    import_csv(client, csv_file)
    assert client.get("/api/decks/" + d["id"]).json()["status"] == "assembled"
    import_csv(client, csv_bytes(["Elvish Mystic,1,p3,normal,en,NM,Main,collection"]))
    conflict = client.get("/api/decks/" + d["id"]).json()
    assert (
        conflict["status"] == "conflict"
        and conflict["allocations"][0]["item_id"] == item["item_id"]
    )
    assert conflict["allocations"][0]["owned_quantity"] == 0
    assert client.get("/api/collection").json()["total"] == 1
    assert client.get("/api/stats").json()["cards"] == 1
    assert "mrd" not in [s["code"] for s in client.get("/api/filters/options").json()["sets"]]
    # A later CSV restores the very same physical record, resolving the conflict.
    import_csv(client, csv_file)
    assert client.get("/api/decks/" + d["id"]).json()["status"] == "assembled"


def test_editing_reserved_entry_retains_reservation_for_review(client, csv_file):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry()])
    item = client.get("/api/decks/" + d["id"] + "/inventory").json()[0]
    d = client.post(
        "/api/decks/" + d["id"] + "/allocations",
        json={
            "revision": d["revision"],
            "assemble": True,
            "allocations": [
                {"entry_id": d["entries"][0]["id"], "item_id": item["item_id"], "quantity": 1}
            ],
        },
    ).json()
    d = save(client, d, [])
    assert d["physical_conflict"] and len(d["allocations"]) == 1
    released = client.post(
        "/api/decks/" + d["id"] + "/allocations",
        json={"revision": d["revision"], "allocations": []},
    ).json()
    assert released["status"] == "building" and not released["allocations"]


def test_cannot_assign_wrong_card_or_over_entry_count(client, csv_file):
    import_csv(client, csv_file)
    d = save(client, create(client), [entry(), entry("o2")])
    options = client.get("/api/decks/" + d["id"] + "/inventory").json()
    wrong = next(o for o in options if o["card_id"] == "o2")
    assert (
        client.post(
            "/api/decks/" + d["id"] + "/allocations",
            json={
                "revision": d["revision"],
                "allocations": [
                    {
                        "entry_id": next(e["id"] for e in d["entries"] if e["card_id"] == "o1"),
                        "item_id": wrong["item_id"],
                        "quantity": 1,
                    }
                ],
            },
        ).status_code
        == 422
    )


def test_snapshots_and_exports_roundtrip(client, csv_file):
    import_csv(client, csv_file)
    d = save(
        client,
        create(client, "modern"),
        [entry(qty=2), entry("o2", 1, "side"), entry("o3", 1, "maybe")],
    )
    version = client.post(
        "/api/decks/" + d["id"] + "/versions", json={"name": "Antes", "revision": d["revision"]}
    ).json()
    generic = client.get("/api/decks/" + d["id"] + "/export").text
    assert "Maybeboard" in generic and "Sideboard" in generic
    arena = client.get("/api/decks/" + d["id"] + "/export?style=arena").text
    assert "Maybeboard" not in arena and "Deck" in arena
    preview = client.post("/api/decks/imports/preview", json={"text": generic}).json()
    assert preview["can_confirm"] and preview["copies"] == 4
    imported = client.post(
        "/api/decks/imports/confirm",
        json={"token": preview["token"], "name": "Importado", "format": "modern"},
    ).json()
    again = client.post(
        "/api/decks/imports/confirm",
        json={"token": preview["token"], "name": "Importado", "format": "modern"},
    ).json()
    assert again["id"] == imported["id"]
    assert (
        client.delete(f"/api/decks/{imported['id']}?revision={imported['revision']}").status_code
        == 200
    )
    assert client.get("/api/decks/" + imported["id"]).status_code == 404
    d = save(client, d, [entry(qty=1)])
    restored = client.post(
        f"/api/decks/{d['id']}/versions/{version['id']}/restore",
        json={"revision": d["revision"], "name": "Restaurar"},
    ).json()
    assert sum(e["quantity"] for e in restored["entries"]) == 4


def test_unknown_list_rows_block_confirm_and_offline_does_not_create_fake_cards(
    client, monkeypatch
):
    monkeypatch.setattr(scryfall, "request", AsyncMock(side_effect=ValueError("Sin conexión")))
    p = client.post(
        "/api/decks/imports/preview", json={"text": "Deck\n1 Sol Ring\n1 Carta inexistente"}
    ).json()
    assert len(p["entries"]) == 1 and len(p["errors"]) == 1 and not p["can_confirm"]
    assert (
        client.post(
            "/api/decks/imports/confirm",
            json={"token": p["token"], "name": "Error", "format": "modern"},
        ).status_code
        == 409
    )


def test_catalog_unowned_search_cache_and_format_flags(client, csv_file, monkeypatch):
    import_csv(client, csv_file)
    d = create(client, "modern")
    fake = card_data(
        "new-print", "new-oracle", "New Catalog Card", colors=["R"], legalities={"modern": "legal"}
    )
    request = AsyncMock(return_value={"data": [fake], "has_more": False, "total_cards": 1})
    monkeypatch.setattr(scryfall, "request", request)
    path = f"/api/decks/{d['id']}/catalog?source=catalog&online=true&q=New&legal=true"
    result = client.get(path)
    assert result.status_code == 200, result.text
    assert result.json()["items"][0]["stock"]["owned"] == 0
    client.get(path)
    assert request.await_count == 1
    assert client.get("/api/collection?q=New").json()["total"] == 0
    local = client.get(f"/api/decks/{d['id']}/catalog?source=catalog&q=New").json()
    assert local["total"] == 1
    detail = client.get("/api/cards/new-oracle").json()
    assert not detail["copies"]


def test_maybeboard_and_copy_exceptions_and_restricted_rules():
    ring = card_data(legalities={"modern": "legal", "commander": "legal", "vintage": "restricted"})
    rows = [
        {
            "card_id": "x",
            "quantity": 60,
            "zone": "main",
            "data": {**ring, "type_line": "Basic Land — Plains"},
        },
        {
            "card_id": "y",
            "quantity": 10,
            "zone": "maybe",
            "data": {**ring, "legalities": {"modern": "banned"}},
        },
    ]
    assert validate("modern", rows)["status"] == "valid"
    assert not any(e["code"] == "legality" for e in validate("modern", rows)["errors"])
    assert copy_limit(
        {**ring, "oracle_text": "A deck can have up to nine cards named Fixture."}, 1
    ) == (9, False)
    assert copy_limit(
        {**ring, "oracle_text": "A deck can have any number of cards named Fixture."}, 1
    ) == (None, False)
    result = validate("vintage", [{"card_id": "x", "quantity": 2, "zone": "main", "data": ring}])
    assert any(e["code"] == "copies" for e in result["errors"])


def test_commander_eligibility_and_pairing_are_data_driven():
    a = card_data("a", "a", "A", type_line="Legendary Creature — Human", oracle_text="Partner")
    b = card_data("b", "b", "B", type_line="Legendary Creature — Elf", oracle_text="Partner")
    assert commander_pair(a, b) is True
    assert commander_pair(a, {**b, "oracle_text": ""}) is False
    background = {**b, "type_line": "Legendary Enchantment — Background", "oracle_text": ""}
    assert commander_pair({**a, "oracle_text": "Choose a Background"}, background) is True
    special = {
        **a,
        "type_line": "Legendary Planeswalker",
        "oracle_text": "A can be your commander.",
    }
    rows = [
        {"card_id": "a", "quantity": 1, "zone": "commander", "data": special},
        {
            "card_id": "b",
            "quantity": 99,
            "zone": "main",
            "data": card_data(type_line="Basic Land — Wastes"),
        },
    ]
    assert not any(e["code"] == "commander_invalid" for e in validate("commander", rows)["errors"])
    assert any(
        e["code"] == "commander_invalid"
        for e in validate(
            "commander", [{"card_id": "b", "quantity": 1, "zone": "commander", "data": background}]
        )["errors"]
    )


def test_text_parser_arena_suffixes_and_zones():
    rows, errors = parse_list(
        "Commander\n1 A\n\nDeck\n4x Sol Ring (CMM) 410\nSideboard\n1 B\nMaybeboard\n2 C"
    )
    assert not errors and [r["zone"] for r in rows] == ["commander", "main", "side", "maybe"]
    assert rows[1]["set_code"] == "cmm" and rows[1]["collector_number"] == "410"
    assert parse_list("Deck\n0 Sol Ring")[1]


def test_ambiguous_import_row_blocks_confirmation_until_resolved(client):
    from backend.database import Session
    from backend.services.scryfall import store

    with Session() as db:
        store(db, card_data("amb-p1", "amb-o1", "Ambiguous Fixture"))
        store(db, card_data("amb-p2", "amb-o2", "Ambiguous Fixture"))
        db.commit()
    text = "1 Sol Ring\n1 Ambiguous Fixture"
    result = client.post("/api/decks/imports/preview", json={"text": text}).json()
    assert not result["can_confirm"] and len(result["errors"]) == 1
    assert len(result["errors"][0]["choices"]) == 2
    fixed = client.post(
        "/api/decks/imports/preview", json={"text": text, "resolutions": {"2": "amb-o2"}}
    ).json()
    assert fixed["can_confirm"] and fixed["copies"] == 2


def test_catalog_printing_price_and_inventory_filters_use_matching_copies(client, csv_file):
    import_csv(client, csv_file)
    d = create(client)
    path = f"/api/decks/{d['id']}/catalog?source=catalog"
    assert client.get(path + "&set=cmm&price_min=3&unknown=exclude").json()["total"] == 0
    assert client.get(path + "&set=mrd&price_min=3&unknown=exclude").json()["total"] == 1
    assert client.get(path + "&folder=Trade&language=en").json()["total"] == 0
    assert client.get(path + "&folder=Trade&language=es").json()["total"] == 1
    assert client.get(path + "&format=modern&legality=legal").json()["total"] == 0
    first = client.get(path + "&online=true&page_size=1").json()
    second = client.get(path + "&online=true&page_size=1&page=2").json()
    assert (
        len(first["items"]) == 1 and first["items"][0]["card_id"] != second["items"][0]["card_id"]
    )


def test_commander_catalog_hides_full_cards_before_paging_and_restores_removed_cards(
    client, csv_file
):
    from backend.database import Session
    from backend.services.scryfall import store

    import_csv(client, csv_file)
    with Session() as db:
        for id, name, line, text in [
            ("leader", "Leader", "Legendary Creature — Human", ""),
            ("basic", "Wastes", "Basic Land — Wastes", ""),
            (
                "many",
                "Many Copies",
                "Artifact",
                "A deck can have any number of cards named Many Copies.",
            ),
            (
                "nine",
                "Nine Copies",
                "Artifact",
                "A deck can have up to nine cards named Nine Copies.",
            ),
        ]:
            store(db, card_data(id, id, name, type_line=line, oracle_text=text))
        db.commit()
    rows = [
        entry("leader", 1, "commander"),
        entry(),
        entry("basic", 20),
        entry("many", 30),
        entry("nine", 8),
    ]
    deck = save(client, create(client, "commander"), rows)
    path = f"/api/decks/{deck['id']}/catalog?source=catalog"
    result = client.get(path).json()
    ids = {card["card_id"] for card in result["items"]}
    assert {"o1", "leader"}.isdisjoint(ids)
    assert {"basic", "many", "nine"} <= ids
    assert client.get(path + "&page_size=1").json()["total"] == result["total"]
    assert client.get(path + "&page_size=1").json()["items"]
    deck = save(client, deck, [entry("leader", 1, "commander"), entry("nine", 9)])
    ids = {card["card_id"] for card in client.get(path).json()["items"]}
    assert "o1" in ids and "nine" not in ids
    # Maybeboard candidates do not consume the singleton allowance of the actual deck.
    save(client, deck, [entry("leader", 1, "commander"), entry("o1", 1, "maybe")])
    assert "o1" in {card["card_id"] for card in client.get(path).json()["items"]}
