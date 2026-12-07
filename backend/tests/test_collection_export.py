import csv
import io

from conftest import import_csv
from test_manual_preservation import add

from backend.database import Session
from backend.models import CollectionItem
from backend.services.manabox import counts, parse_csv


def test_full_export_includes_manual_stock_and_all_folders_ignoring_view_filters(client, csv_file):
    import_csv(client, csv_file)
    manual = add(client, "p1", 3, 'Carpeta; "especial"\nÁlbum')
    with Session() as db:
        item = db.get(CollectionItem, manual["item_id"])
        item.extra = {"Purchase price": "1.25", "Comentario": 'Árbol; "mágico"\nsegunda línea'}
        db.commit()
    response = client.get("/api/collection/export?q=NoExiste&page=999&folder=Trade")
    assert response.status_code == 200 and response.content.startswith(b"\xef\xbb\xbf")
    assert "text/csv" in response.headers["content-type"]
    assert "the-hedron-coleccion.csv" in response.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig")), delimiter=";"))
    assert len(rows) == 5 and sum(int(row["Quantity"]) for row in rows) == 11
    extra = next(row for row in rows if row["Binder Name"].startswith("Carpeta;"))
    assert extra["Manual quantity"] == "3" and extra["Purchase price"] == "1.25"
    assert extra["Comentario"] == 'Árbol; "mágico"\nsegunda línea'
    parsed = parse_csv(response.content)
    assert not parsed["errors"] and not parsed["excluded"]
    expected = [
        {
            "printing_id": row["Scryfall ID"],
            "quantity": int(row["Quantity"]),
            "language": row["Language"],
            "condition": row["Condition"],
            "finish": "nonfoil" if row["Foil"] == "normal" else row["Foil"],
            "folder": row["Binder Name"],
        }
        for row in rows
    ]
    assert counts([{**row, "printing_id": row["scryfall_id"]} for row in parsed["rows"]]) == counts(
        expected
    )
    assert client.get("/api/stats").json()["copies"] == 11


def test_empty_collection_exports_headers_and_zero_quantity_history_is_excluded(client, csv_file):
    first = client.get("/api/collection/export")
    assert first.status_code == 200
    assert list(csv.DictReader(io.StringIO(first.content.decode("utf-8-sig")), delimiter=";")) == []
    import_csv(client, csv_file)
    with Session() as db:
        for item in db.query(CollectionItem).all():
            item.quantity = item.manual_quantity = 0
        db.commit()
    assert client.get("/api/collection/export").content == first.content
