from sqlalchemy import select

from backend.models import CardPreference, CollectionItem


def active_preferences(db, card_ids):
    return dict(
        db.execute(
            select(CardPreference.card_id, CardPreference.printing_id)
            .join(CollectionItem, CollectionItem.printing_id == CardPreference.printing_id)
            .where(CardPreference.card_id.in_(card_ids), CollectionItem.quantity > 0)
            .distinct()
        ).all()
    )
