import hashlib
import json

from sqlalchemy import func, select

from backend.models import CollectionItem, Deck, DeckAllocation, Printing


def removal_context(db, card_id):
    items = list(
        db.scalars(
            select(CollectionItem)
            .join(Printing, Printing.id == CollectionItem.printing_id)
            .where(Printing.card_id == card_id, CollectionItem.quantity > 0)
            .order_by(CollectionItem.id)
        )
    )
    fingerprint = hashlib.sha256(
        json.dumps([(i.id, i.quantity, i.manual_quantity) for i in items]).encode()
    ).hexdigest()
    reservations = {}
    for item_id, deck_id, name, quantity in db.execute(
        select(DeckAllocation.item_id, Deck.id, Deck.name, func.sum(DeckAllocation.quantity))
        .join(Deck, Deck.id == DeckAllocation.deck_id)
        .where(DeckAllocation.item_id.in_([i.id for i in items]))
        .group_by(DeckAllocation.item_id, Deck.id, Deck.name)
        .order_by(Deck.name, Deck.id)
    ):
        reservations.setdefault(item_id, []).append(
            {"id": deck_id, "name": name, "quantity": quantity}
        )
    return items, fingerprint, reservations
