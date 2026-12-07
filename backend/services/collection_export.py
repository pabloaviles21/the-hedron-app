"""Lossless CSV of current physical inventory, independent of collection filters."""

import csv
import io

from sqlalchemy import select

from backend.models import Card, CollectionItem, Printing


def export_csv(db):
    rows = db.execute(
        select(CollectionItem, Printing, Card)
        .join(Printing, Printing.id == CollectionItem.printing_id)
        .join(Card, Card.id == Printing.card_id)
        .where(CollectionItem.quantity > 0)
        .order_by(
            Card.name,
            Printing.set_code,
            Printing.collector_number,
            CollectionItem.language,
            CollectionItem.finish,
            CollectionItem.folder,
            CollectionItem.id,
        )
    ).all()
    headers = [
        "Name",
        "Quantity",
        "Scryfall ID",
        "Set code",
        "Set name",
        "Collector number",
        "Foil",
        "Language",
        "Condition",
        "Binder Name",
        "Binder Type",
        "Manual quantity",
    ]
    extra_headers = sorted(
        {key for item, _, _ in rows for key in item.extra if key not in headers and key != "source"}
    )
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=headers + extra_headers, delimiter=";")
    writer.writeheader()
    for item, printing, card in rows:
        writer.writerow(
            {
                **{key: item.extra.get(key, "") for key in extra_headers},
                "Name": card.name,
                "Quantity": item.quantity,
                "Scryfall ID": printing.id,
                "Set code": printing.set_code,
                "Set name": printing.data.get("set_name", printing.set_code),
                "Collector number": printing.collector_number,
                "Foil": "normal" if item.finish == "nonfoil" else item.finish,
                "Language": item.language,
                "Condition": item.condition,
                "Binder Name": item.folder,
                "Binder Type": "collection",
                "Manual quantity": item.manual_quantity,
            }
        )
    return output.getvalue().encode("utf-8-sig")
