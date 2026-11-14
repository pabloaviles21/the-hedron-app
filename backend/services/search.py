from sqlalchemy import Float, and_, case, cast, exists, func, or_, select

from backend.models import Card, Favorite, Printing
from backend.models import CollectionItem as Item
from backend.services.card_filters import (
    basic_condition,
    creature_condition,
    has_creature_filter,
    name_condition,
    treatment_condition,
)
from backend.services.preferences import active_preferences


def unit_price():
    return cast(
        case(
            (Item.finish == "nonfoil", Printing.data["prices"]["eur"].as_string()),
            (Item.finish == "foil", Printing.data["prices"]["eur_foil"].as_string()),
            else_=None,
        ),
        Float,
    )


def image(data):
    return (
        data.get("image_uris")
        or next(
            (f["image_uris"] for f in data.get("card_faces", []) if f.get("image_uris")),
            {},
        )
    ).get("normal")


def collection(db, f, ids_only=False, include_basics=False):
    price = unit_price()
    # Aggregation always uses the entire owned inventory, independent of matching copies.
    totals = (
        select(
            Printing.card_id.label("card_id"),
            func.sum(Item.quantity).label("copies"),
            func.count(func.distinct(Printing.id)).label("printings"),
            func.sum(Item.quantity * price).label("value"),
            func.sum(case((price.is_(None), Item.quantity), else_=0)).label("unpriced"),
            func.max(price).label("price"),
            func.min(Printing.id).label("representative"),
            func.max(
                case(
                    (Printing.rarity == "mythic", 4),
                    (Printing.rarity == "rare", 3),
                    (Printing.rarity == "uncommon", 2),
                    else_=1,
                )
            ).label("rarity"),
        )
        .outerjoin(Item, Item.printing_id == Printing.id)
        .where(or_(Item.quantity > 0, basic_condition(Printing.data) if include_basics else False))
        .group_by(Printing.card_id)
        .subquery()
    )
    conditions = [
        or_(Item.quantity > 0, basic_condition(Printing.data) if include_basics else False)
    ]
    if f.treatment:
        conditions.append(treatment_condition(Printing.data, f.treatment))
    for key, col in [
        ("set", Printing.set_code),
        ("number", Printing.collector_number),
        ("rarity", Printing.rarity),
        ("folder", Item.folder),
        ("language", Item.language),
        ("finish", Item.finish),
        ("condition", Item.condition),
    ]:
        value = getattr(f, key)
        if value:
            if key == "set":
                conditions.append(
                    or_(
                        Printing.set_code == value.lower(),
                        Printing.data["set_name"].as_string().icontains(value, autoescape=True),
                    )
                )
            else:
                conditions.append(col == value)
    if f.price_min is not None:
        conditions.append(
            or_(price >= f.price_min, price.is_(None))
            if f.unknown == "include"
            else price >= f.price_min
        )
    if f.price_max is not None:
        conditions.append(
            or_(price <= f.price_max, price.is_(None))
            if f.unknown == "include"
            else price <= f.price_max
        )
    if f.unknown == "exclude":
        conditions.append(price.is_not(None))
    if f.unknown == "only":
        conditions.append(price.is_(None))
    matches = (
        select(Printing.card_id.label("card_id"), func.sum(Item.quantity).label("matched"))
        .outerjoin(Item, Item.printing_id == Printing.id)
        .where(*conditions)
        .group_by(Printing.card_id)
        .subquery()
    )
    stmt = (
        select(Card, totals, matches.c.matched)
        .join(totals, totals.c.card_id == Card.id)
        .join(matches, matches.c.card_id == Card.id)
    )
    if f.favorites_only:
        stmt = stmt.where(exists(select(Favorite.card_id).where(Favorite.card_id == Card.id)))
    if has_creature_filter(f):
        stmt = stmt.where(creature_condition(Card.data, f))
    if f.q:
        stmt = stmt.where(name_condition(Card.name, Card.data, f.q))
    if f.oracle:
        # Includes both faces in double-faced cards.
        faces = func.json_each(Card.data, "$.card_faces").table_valued("value").alias("faces")
        stmt = stmt.where(
            or_(
                Card.data["oracle_text"].as_string().icontains(f.oracle, autoescape=True),
                exists(
                    select(1)
                    .select_from(faces)
                    .where(
                        func.lower(func.json_extract(faces.c.value, "$.oracle_text")).contains(
                            f.oracle.lower(), autoescape=True
                        )
                    )
                ),
            )
        )
    for field, lo, hi in [
        (Card.cmc, f.mana_min, f.mana_max),
        (totals.c.copies, f.copies_min, f.copies_max),
        (totals.c.value, f.value_min, f.value_max),
    ]:
        if lo is not None:
            stmt = stmt.where(field >= lo)
        if hi is not None:
            stmt = stmt.where(field <= hi)
    for key in ("type", "subtype"):
        value = getattr(f, key)
        if value:
            tokens = (
                func.json_each(Card.data, "$." + ("types" if key == "type" else "subtypes"))
                .table_valued("value")
                .alias("tokens")
            )
            stmt = stmt.where(
                exists(
                    select(1).select_from(tokens).where(func.lower(tokens.c.value) == value.lower())
                )
            )
    if f.format:
        stmt = stmt.where(func.json_extract(Card.data, "$.legalities." + f.format) == f.legality)
    if f.colors:
        selected = set(f.colors) - {"C"}
        field = func.json_extract(Card.data, "$." + f.color_field)
        # JSON arrays are serialized with quoted one-letter symbols; instr is exact here.
        has = {c: func.instr(field, '"' + c + '"') > 0 for c in "WUBRG"}
        empty = func.json_array_length(field) == 0
        if f.color_mode == "exact":
            stmt = stmt.where(and_(*(has[c] if c in selected else ~has[c] for c in "WUBRG")))
        elif f.color_mode == "subset":
            stmt = stmt.where(and_(True, *(~has[c] for c in "WUBRG" if c not in selected)))
        elif f.color_mode == "all":
            stmt = stmt.where(empty if not selected else and_(*(has[c] for c in selected)))
        else:
            stmt = stmt.where(
                or_(*([has[c] for c in selected] + ([empty] if "C" in f.colors else [])))
            )
    if ids_only:
        return list(db.scalars(stmt.with_only_columns(Card.id)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    sorts = {
        "name": Card.name.asc(),
        "name_desc": Card.name.desc(),
        "mana": Card.cmc.asc(),
        "mana_desc": Card.cmc.desc(),
        "rarity": totals.c.rarity.desc(),
        "copies": totals.c.copies.desc(),
        "copies_asc": totals.c.copies.asc(),
        "price": totals.c.price.desc().nulls_last(),
        "price_asc": totals.c.price.asc().nulls_last(),
        "value": totals.c.value.desc().nulls_last(),
    }
    rows = db.execute(
        stmt.order_by(sorts[f.sort], Card.name, Card.id)
        .offset((f.page - 1) * f.page_size)
        .limit(f.page_size)
    ).all()
    preferences = active_preferences(db, [r.Card.id for r in rows])
    printing_ids = [preferences.get(r.Card.id, r.representative) for r in rows]
    favorite_ids = set(
        db.scalars(select(Favorite.card_id).where(Favorite.card_id.in_([r.Card.id for r in rows])))
    )
    pictures = (
        {p.id: p for p in db.scalars(select(Printing).where(Printing.id.in_(printing_ids)))}
        if rows
        else {}
    )
    items = [
        {
            "id": r.Card.id,
            "name": r.Card.name,
            "cmc": r.Card.cmc,
            "copies": r.copies,
            "printings": r.printings,
            "value": round(r.value, 2) if r.value is not None else None,
            "unpriced": r.unpriced,
            "price": r.price,
            "matched": r.matched,
            "image": image(pictures[preferences.get(r.Card.id, r.representative)].data),
            "favorite": r.Card.id in favorite_ids,
        }
        for r in rows
    ]
    return {"items": items, "total": total, "page": f.page, "page_size": f.page_size}
