from conftest import csv_bytes, import_csv

from backend.database import Session
from backend.models import Favorite
from backend.services.scryfall import store


def test_favorite_is_persisted_shared_by_printings_and_idempotent(client, csv_file):
    import_csv(client, csv_file)
    assert client.get("/api/favorites").json()["total"] == 0
    for _ in range(2):
        response = client.post("/api/cards/o1/favorite", json={"favorite": True})
        assert response.status_code == 200
    result = client.get("/api/favorites").json()
    assert result["total"] == 1
    assert result["items"][0]["copies"] == 3
    assert result["items"][0]["printings"] == 2
    assert result["items"][0]["favorite"]
    assert client.get("/api/cards/o1").json()["favorite"]
    assert client.get("/api/collection?favorites_only=true").json()["total"] == 1
    with Session() as db:
        assert db.get(Favorite, "o1") is not None
    for _ in range(2):
        assert client.post("/api/cards/o1/favorite", json={"favorite": False}).status_code == 200
    assert not client.get("/api/cards/o1").json()["favorite"]
    assert client.get("/api/favorites").json()["total"] == 0


def test_favorites_survive_metadata_and_inventory_replacement(client, csv_file):
    import_csv(client, csv_file)
    client.post("/api/cards/o1/favorite", json={"favorite": True})
    with Session() as db:
        from conftest import card_data

        store(db, card_data(price="6.00"))
        db.commit()
    import_csv(client, csv_file)
    assert client.get("/api/favorites").json()["total"] == 1
    # Temporarily absent cards disappear from the home but remember the preference.
    import_csv(client, csv_bytes(["Elvish Mystic,1,p3,normal,en,NM,Main,collection"]))
    assert client.get("/api/favorites").json()["total"] == 0
    import_csv(client, csv_file)
    assert client.get("/api/favorites").json()["total"] == 1


def test_unowned_and_unknown_cards_cannot_be_favorited(client):
    assert client.post("/api/cards/o1/favorite", json={"favorite": True}).status_code == 404
    assert client.post("/api/cards/missing/favorite", json={"favorite": True}).status_code == 404
    assert client.get("/api/favorites?page_size=101").status_code == 422


def test_default_color_matching_excludes_colorless_and_multicolored(client, csv_file):
    import_csv(client, csv_file)
    green = client.get("/api/collection?colors=G").json()
    assert [c["id"] for c in green["items"]] == ["o2"]
    assert client.get("/api/collection?colors=W").json()["total"] == 0
    assert client.get("/api/collection?colors=W&color_mode=any").json()["items"][0]["id"] == "o3"
    assert client.get("/api/collection?colors=G&color_mode=subset").json()["total"] == 2
    assert client.get("/api/collection?colors=GC&color_mode=any").json()["total"] == 2
    assert client.get("/api/collection?colors=C").json()["items"][0]["id"] == "o1"


def test_favorite_limit_preserves_existing_choices_and_allows_replacement(client):
    from conftest import card_data

    from backend.main import MAX_FAVORITES

    with Session() as db:
        for index in range(MAX_FAVORITES + 1):
            store(db, card_data(f"limit-print-{index}", f"limit-card-{index}", f"Fixture {index}"))
        db.commit()
    import_csv(
        client,
        csv_bytes(
            [
                f"Fixture {i},1,limit-print-{i},normal,en,NM,Main,collection"
                for i in range(MAX_FAVORITES + 1)
            ]
        ),
    )
    for index in range(MAX_FAVORITES):
        assert (
            client.post(
                f"/api/cards/limit-card-{index}/favorite", json={"favorite": True}
            ).status_code
            == 200
        )
    response = client.post(
        f"/api/cards/limit-card-{MAX_FAVORITES}/favorite", json={"favorite": True}
    )
    assert response.status_code == 409 and str(MAX_FAVORITES) in response.json()["detail"]
    assert (
        client.post("/api/cards/limit-card-0/favorite", json={"favorite": True}).status_code == 200
    )
    assert client.get("/api/favorites").json()["total"] == MAX_FAVORITES
    client.post("/api/cards/limit-card-0/favorite", json={"favorite": False})
    assert (
        client.post(
            f"/api/cards/limit-card-{MAX_FAVORITES}/favorite", json={"favorite": True}
        ).status_code
        == 200
    )
