import hashlib
import json
from collections import Counter
from decimal import Decimal, InvalidOperation
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select

from backend.models import Card, Deck, DeckEntry, Printing, WantEntry, WantList, now
from backend.services.card_filters import is_basic
from backend.services.decks import availability, printing_for
from backend.services.search import image


def shortages(db, deck, stock=None):
    stock = stock if stock is not None else availability(db)
    quantities, cards, preferred = Counter(), {}, {}
    for entry, card in db.execute(
        select(DeckEntry, Card)
        .join(Card, Card.id == DeckEntry.card_id)
        .where(DeckEntry.deck_id == deck.id, DeckEntry.zone != "maybe", DeckEntry.quantity > 0)
        .order_by(DeckEntry.zone, DeckEntry.id)
    ):
        if is_basic(card.data):
            continue
        quantities[card.id] += entry.quantity
        cards[card.id] = card
        preferred.setdefault(card.id, entry.printing_id)
    result = []
    for card_id, quantity in quantities.items():
        missing = max(0, quantity - stock.get(card_id, {}).get("owned", 0))
        if missing:
            printing = printing_for(db, card_id, preferred[card_id])
            finishes = (
                printing.data.get("finishes", ["nonfoil", "foil"]) if printing else ["nonfoil"]
            )
            finish = (
                "nonfoil"
                if "nonfoil" in finishes
                else "foil"
                if "foil" in finishes
                else "etched"
                if "etched" in finishes
                else "nonfoil"
            )
            result.append(
                {
                    "id": "auto:" + card_id,
                    "card_id": card_id,
                    "quantity": missing,
                    "printing_id": printing.id if printing else None,
                    "finish": finish,
                }
            )
    return sorted(result, key=lambda row: cards[row["card_id"]].name)


def sync_deck_wants(db, deck_ids=None):
    db.flush()
    query = select(Deck).where(Deck.archived.is_(False))
    if deck_ids is not None:
        query = query.where(Deck.id.in_(deck_ids))
    stock = availability(db)
    for deck in db.scalars(query):
        rows = shortages(db, deck, stock)
        current = db.scalar(select(WantList).where(WantList.source_deck_id == deck.id))
        signature = hashlib.sha256(
            json.dumps([deck.name, rows], sort_keys=True).encode()
        ).hexdigest()
        if not current and rows:
            db.add(
                WantList(
                    id=str(uuid4()),
                    name=("Faltantes · " + deck.name)[:120],
                    source_deck_id=deck.id,
                    signature=signature,
                )
            )
        elif current and current.signature != signature:
            current.name = ("Faltantes · " + deck.name)[:120]
            current.signature, current.updated_at = signature, now()
            current.revision += 1
    db.flush()


def require_list(db, id, revision=None, editable=False):
    want = db.get(WantList, id)
    if not want:
        raise HTTPException(404, "Lista Wants no encontrada.")
    if revision is not None and want.revision != revision:
        raise HTTPException(409, "La lista cambió en otra ventana. Recárgala antes de continuar.")
    if editable and want.source_deck_id:
        raise HTTPException(
            409,
            "Esta lista se actualiza desde su mazo. Edita el mazo o crea una copia independiente.",
        )
    return want


def price(data, finish):
    raw = data.get("prices", {}).get(
        {"nonfoil": "eur", "foil": "eur_foil", "etched": "eur_etched"}[finish]
    )
    try:
        value = Decimal(str(raw))
        return value if value.is_finite() and value >= 0 else None
    except InvalidOperation:
        return None


def view(db, want):
    deck = db.get(Deck, want.source_deck_id) if want.source_deck_id else None
    rows = [
        {
            "id": e.id,
            "card_id": e.card_id,
            "printing_id": e.printing_id,
            "finish": e.finish,
            "quantity": e.quantity,
            "automatic": False,
        }
        for e in db.scalars(select(WantEntry).where(WantEntry.list_id == want.id))
    ]
    if deck:
        rows = [{**row, "automatic": True} for row in shortages(db, deck)] + rows
    items, known, unpriced, priced = [], Decimal("0"), 0, 0
    for row in rows:
        card, printing = (
            db.get(Card, row["card_id"]),
            db.get(Printing, row["printing_id"]) if row["printing_id"] else None,
        )
        data = printing.data if printing else card.data
        unit = price(data, row["finish"])
        total = unit * row["quantity"] if unit is not None else None
        if total is None:
            unpriced += row["quantity"]
        else:
            priced += row["quantity"]
            known += total
        items.append(
            {
                **row,
                "name": card.name,
                "image": image(data),
                "set_name": data.get("set_name", ""),
                "number": data.get("collector_number", ""),
                "unit_price": float(unit) if unit is not None else None,
                "total": float(total.quantize(Decimal("0.01"))) if total is not None else None,
                "price_updated_at": printing.updated_at if printing else None,
                "scryfall_uri": data.get("scryfall_uri"),
            }
        )
    return {
        "id": want.id,
        "name": ("Faltantes · " + deck.name)[:120] if deck else want.name,
        "notes": want.notes,
        "revision": want.revision,
        "created_at": want.created_at,
        "updated_at": want.updated_at,
        "source_deck_id": want.source_deck_id,
        "source_deck_name": deck.name if deck else None,
        "source_archived": deck.archived if deck else False,
        "automatic": bool(deck),
        "items": sorted(items, key=lambda e: (e["name"], e["printing_id"] or "", e["finish"])),
        "copies": sum(e["quantity"] for e in items),
        "unknown_copies": unpriced,
        "total": float(known.quantize(Decimal("0.01"))) if priced or not items else None,
        "partial": bool(unpriced),
        "empty": not items,
    }


def changed(want):
    want.revision += 1
    want.updated_at = now()
