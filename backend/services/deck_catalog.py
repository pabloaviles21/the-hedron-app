import hashlib
import json
from datetime import datetime, timezone

from sqlalchemy import Float, and_, cast, func, or_, select

from backend.models import Card, CatalogQuery, DeckEntry, Printing, now
from backend.services.card_filters import (
    basic_aliases,
    basic_condition,
    creature_condition,
    has_creature_filter,
    name_condition,
    treatment_condition,
)
from backend.services.deck_rules import commander_pair, copy_limit, eligible_commander
from backend.services.decks import availability, card_info
from backend.services.scryfall import scryfall, store
from backend.services.search import collection


def quoted(value):
    return '"' + value.replace("\\", "").replace('"', "") + '"'


async def search(
    db,
    deck,
    f,
    source="collection",
    online=False,
    legal=False,
    compatible=False,
    available=False,
    not_included=False,
    zone="main",
    guided=True,
):
    stock = availability(db, deck.id)
    commanders = list(
        db.scalars(
            select(Card)
            .join(DeckEntry, DeckEntry.card_id == Card.id)
            .where(
                DeckEntry.deck_id == deck.id, DeckEntry.zone == "commander", DeckEntry.quantity > 0
            )
        )
    )
    identity = {c for card in commanders for c in card.data.get("color_identity", [])}
    commander_selection = (
        deck.format == "commander" and guided and (not commanders or zone == "commander")
    )
    if deck.format == "commander" and guided:
        legal = True
        compatible = not commander_selection
    present = set(
        db.scalars(
            select(DeckEntry.card_id).where(DeckEntry.deck_id == deck.id, DeckEntry.quantity > 0)
        )
    )
    error = None
    has_more = False
    cached = True
    remote_query = False
    if source == "collection":
        ids = collection(db, f, ids_only=True, include_basics=not commander_selection)
        query = select(Card).where(Card.id.in_(ids)).order_by(Card.name, Card.id)
    else:
        if online and (f.q.strip() or f.oracle or f.type or f.set):
            remote_query = True
            terms = [f.q.strip()] if f.q.strip() else ["game:paper"]
            aliases = basic_aliases(f.q, exact=True)
            if aliases:
                terms = ["(" + " or ".join("!" + quoted(name) for name in aliases) + ")"]
            for key, value in [
                ("o", f.oracle),
                ("t", f.type),
                ("t", f.subtype),
                ("s", f.set),
                ("r", f.rarity),
                ("cn", f.number),
            ]:
                if value:
                    terms.append(f"{key}:{quoted(value)}")
            if f.mana_min is not None:
                terms.append(f"mv>={f.mana_min}")
            if f.mana_max is not None:
                terms.append(f"mv<={f.mana_max}")
            for field, key in [("power", "pow"), ("toughness", "tou")]:
                for suffix, op in [("_min", ">="), ("_max", "<=")]:
                    value = getattr(f, field + suffix)
                    if value is not None:
                        terms.append(f"{key}{op}{value}")
            if has_creature_filter(f):
                terms.append("t:creature")
            if f.treatment:
                terms.append(
                    {
                        "borderless": "border:borderless",
                        "full_art": "is:fullart",
                        "retro": "(frame:1993 or frame:1997)",
                        "serialized": "is:serialized",
                    }.get(f.treatment, "frame:" + f.treatment)
                )
            if legal and deck.format != "custom":
                terms.append(f"f:{deck.format}")
            if commander_selection:
                terms.append("(is:commander or t:background)" if commanders else "is:commander")
            if compatible and commanders:
                terms.append("id<=" + ("".join(sorted(identity)) or "c"))
            params = {"q": " ".join(terms), "unique": "cards", "page": f.page, "order": "name"}
            key = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()
            cache = db.get(CatalogQuery, key)
            stale = (
                not cache
                or (
                    datetime.now(timezone.utc) - datetime.fromisoformat(cache.updated_at)
                ).total_seconds()
                > 86400
            )
            if stale:
                try:
                    payload = await scryfall.request("/cards/search", params)
                    remote_ids = []
                    for data in payload.get("data", []):
                        p = store(db, data)
                        remote_ids.append(p.card_id)
                    value = {
                        "ids": remote_ids,
                        "has_more": payload.get("has_more", False),
                        "total": payload.get("total_cards", 0),
                    }
                    if cache:
                        cache.data = value
                        cache.updated_at = now()
                    else:
                        cache = CatalogQuery(key=key, data=value)
                        db.add(cache)
                    db.commit()
                    cached = False
                except ValueError as exc:
                    db.rollback()
                    error = str(exc)
            if cache:
                has_more = cache.data["has_more"]
                query = (
                    select(Card).where(Card.id.in_(cache.data["ids"])).order_by(Card.name, Card.id)
                )
            else:
                query = (
                    select(Card)
                    .where(name_condition(Card.name, Card.data, f.q))
                    .order_by(Card.name, Card.id)
                )
        else:
            query = select(Card).order_by(Card.name, Card.id)
        if f.q and not online:
            query = query.where(name_condition(Card.name, Card.data, f.q))
        if f.format:
            query = query.where(
                func.json_extract(Card.data, "$.legalities." + f.format) == f.legality
            )
        if f.oracle:
            query = query.where(
                or_(
                    Card.data["oracle_text"].as_string().icontains(f.oracle, autoescape=True),
                    func.lower(func.coalesce(Card.data["card_faces"].as_string(), "")).contains(
                        f.oracle.lower(), autoescape=True
                    ),
                )
            )
        if f.mana_min is not None:
            query = query.where(Card.cmc >= f.mana_min)
        if f.mana_max is not None:
            query = query.where(Card.cmc <= f.mana_max)
        for value in [f.type, f.subtype]:
            if value:
                query = query.where(
                    Card.data["type_line"].as_string().icontains(value, autoescape=True)
                )
        if f.colors:
            selected = set(f.colors) - {"C"}
            field = func.json_extract(Card.data, "$." + f.color_field)
            has = {c: func.instr(field, '"' + c + '"') > 0 for c in "WUBRG"}
            empty = func.json_array_length(field) == 0
            if f.color_mode == "exact":
                condition = and_(*(has[c] if c in selected else ~has[c] for c in "WUBRG"))
            elif f.color_mode == "subset":
                condition = and_(True, *(~has[c] for c in "WUBRG" if c not in selected))
            elif f.color_mode == "all":
                condition = and_(*(has[c] for c in selected)) if selected else empty
            else:
                condition = or_(
                    *([has[c] for c in selected] + ([empty] if "C" in f.colors else []))
                )
            query = query.where(condition)
        printing_conditions = []
        if f.treatment:
            printing_conditions.append(treatment_condition(Printing.data, f.treatment))
        if f.set:
            printing_conditions.append(
                or_(
                    Printing.set_code == f.set.lower(),
                    Printing.data["set_name"].as_string().icontains(f.set, autoescape=True),
                )
            )
        if f.number:
            printing_conditions.append(Printing.collector_number == f.number)
        if f.rarity:
            printing_conditions.append(Printing.rarity == f.rarity)
        # These constraints must match the same printing as set, number and rarity.
        if f.price_min is not None or f.price_max is not None or f.unknown != "include":
            p = cast(
                func.coalesce(
                    Printing.data["prices"]["eur"].as_string(),
                    Printing.data["prices"]["eur_foil"].as_string(),
                ),
                Float,
            )
            prices = []
            if f.price_min is not None:
                prices.append(p >= f.price_min)
            if f.price_max is not None:
                prices.append(p <= f.price_max)
            if f.unknown == "include":
                prices = [or_(p.is_(None), and_(*prices))]
            elif f.unknown == "exclude":
                prices.append(p.is_not(None))
            elif f.unknown == "only":
                prices = [p.is_(None)]
            printing_conditions.extend(prices)
        if printing_conditions:
            query = query.where(Card.id.in_(select(Printing.card_id).where(*printing_conditions)))
        if any(
            (
                f.folder,
                f.language,
                f.condition,
                f.finish,
                f.favorites_only,
                f.copies_min is not None,
                f.copies_max is not None,
                f.value_min is not None,
                f.value_max is not None,
            )
        ):
            owned = collection(db, f.model_copy(update={"q": ""}), ids_only=True)
            query = query.where(Card.id.in_(owned))
    if legal and deck.format != "custom":
        query = query.where(
            func.json_extract(Card.data, "$.legalities." + deck.format).in_(["legal", "restricted"])
        )
    if has_creature_filter(f):
        query = query.where(creature_condition(Card.data, f))
    if compatible and commanders:
        field = func.json_extract(Card.data, "$.color_identity")
        query = query.where(
            and_(
                True, *(func.instr(field, '"' + c + '"') == 0 for c in "WUBRG" if c not in identity)
            )
        )
    if available:
        query = query.where(
            or_(
                Card.id.in_([id for id, s in stock.items() if s["available"] > 0]),
                basic_condition(Card.data) if not commander_selection else False,
            )
        )
    if not_included:
        query = query.where(Card.id.not_in(present))
    if deck.format == "commander" and zone != "maybe":
        quantities = dict(
            db.execute(
                select(DeckEntry.card_id, func.sum(DeckEntry.quantity))
                .where(
                    DeckEntry.deck_id == deck.id, DeckEntry.zone != "maybe", DeckEntry.quantity > 0
                )
                .group_by(DeckEntry.card_id)
            ).all()
        )
        full = []
        for card in db.scalars(select(Card).where(Card.id.in_(quantities))):
            limit, unknown = copy_limit(card.data, 1)
            if not unknown and limit is not None and quantities[card.id] >= limit:
                full.append(card.id)
        query = query.where(Card.id.not_in(full))
    if commander_selection:
        # Evaluate explicit permissions and pair rules against Oracle data before pagination.
        line = func.coalesce(
            Card.data["card_faces"][0]["type_line"].as_string(), Card.data["type_line"].as_string()
        )
        text = func.coalesce(
            Card.data["card_faces"][0]["oracle_text"].as_string(),
            Card.data["oracle_text"].as_string(),
            "",
        )
        candidates = query.where(
            or_(
                and_(line.contains("Legendary"), line.contains("Creature")),
                text.icontains("can be your commander"),
                line.contains("Background") if commanders else False,
            )
        )
        ids = [
            c.id
            for c in db.scalars(candidates)
            if (not commanders and eligible_commander(c.data))
            or (
                len(commanders) == 1
                and c.id != commanders[0].id
                and commander_pair(commanders[0].data, c.data) is True
            )
        ]
        query = query.where(Card.id.in_(ids))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    remote = remote_query and cache is not None
    cards = list(
        db.scalars(
            query.limit(175)
            if remote
            else query.offset((f.page - 1) * f.page_size).limit(f.page_size)
        )
    )
    return {
        "items": [
            {
                **card_info(db, card, stock),
                "copy_limit": copy_limit(card.data, 1)[0],
                "copy_limit_unknown": copy_limit(card.data, 1)[1],
            }
            for card in cards
        ],
        "total": total,
        "page": f.page,
        "has_more": has_more if remote else f.page * f.page_size < total,
        "source": source,
        "cached": cached,
        "warning": error,
        "identity_filter_active": compatible and bool(commanders),
        "commander_selection": commander_selection,
    }
