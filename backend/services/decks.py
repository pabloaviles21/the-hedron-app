import statistics
from collections import Counter, defaultdict
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import delete, func, select

from backend.models import Card, Deck, DeckVersion, Printing, WantList, now
from backend.models import CollectionItem as Item
from backend.models import DeckAllocation as Allocation
from backend.models import DeckEntry as Entry
from backend.services.card_filters import is_basic
from backend.services.deck_rules import FORMATS, TYPE_PRIORITY, validate
from backend.services.preferences import active_preferences
from backend.services.search import image


def require_deck(db, id):
    deck = db.get(Deck, id)
    if not deck:
        raise HTTPException(404, "Mazo no encontrado.")
    return deck


def check_revision(deck, revision):
    if deck.revision != revision:
        raise HTTPException(
            409,
            "El mazo cambió en otra ventana. Recarga antes de guardar; tus cambios locales siguen pendientes.",
        )


def availability(db, deck_id=None):
    owned = defaultdict(int)
    for card_id, qty in db.execute(
        select(Printing.card_id, func.sum(Item.quantity))
        .join(Item, Item.printing_id == Printing.id)
        .where(Item.quantity > 0)
        .group_by(Printing.card_id)
    ):
        owned[card_id] = qty
    assigned, here = defaultdict(int), defaultdict(int)
    for card_id, owner, qty in db.execute(
        select(Printing.card_id, Allocation.deck_id, func.sum(Allocation.quantity))
        .join(Item, Item.id == Allocation.item_id)
        .join(Printing, Printing.id == Item.printing_id)
        .group_by(Printing.card_id, Allocation.deck_id)
    ):
        assigned[card_id] += qty
        if owner == deck_id:
            here[card_id] += qty
    return {
        id: {
            "owned": owned[id],
            "assigned_here": here[id],
            "assigned_other": assigned[id] - here[id],
            "free": max(0, owned[id] - assigned[id]),
            "available": max(0, min(owned[id], owned[id] - assigned[id] + here[id])),
        }
        for id in owned.keys() | assigned.keys()
    }


def empty_availability():
    return {"owned": 0, "assigned_here": 0, "assigned_other": 0, "free": 0, "available": 0}


def printing_for(db, card_id, preferred=None):
    if preferred:
        printing = db.get(Printing, preferred)
        if printing and printing.card_id == card_id:
            return printing
    preference = active_preferences(db, [card_id]).get(card_id)
    if preference:
        return db.get(Printing, preference)
    owned = db.scalar(
        select(Printing)
        .join(Item, Item.printing_id == Printing.id)
        .where(Printing.card_id == card_id, Item.quantity > 0)
        .order_by(Printing.id)
        .limit(1)
    )
    return owned or db.scalar(
        select(Printing).where(Printing.card_id == card_id).order_by(Printing.id).limit(1)
    )


def card_info(db, card, stock, preferred=None):
    printing = printing_for(db, card.id, preferred)
    data = printing.data if printing else card.data
    prices = data.get("prices", {})
    price = prices.get("eur") or prices.get("eur_foil")
    types = card.data.get("types", [])
    return {
        "card_id": card.id,
        "name": card.name,
        "cmc": card.cmc,
        "image": image(data),
        "printing_id": printing.id if printing else None,
        "type_line": card.data.get("type_line", ""),
        "types": types,
        "primary_type": next((t for t in TYPE_PRIORITY if t in types), "Other"),
        "colors": card.data.get("colors", []),
        "identity": card.data.get("color_identity", []),
        "price": float(price) if price is not None else None,
        "is_basic": is_basic(card.data),
        "stock": stock.get(card.id, empty_availability()),
        "data": card.data,
    }


def allocation_rows(db, deck_id):
    totals = dict(
        db.execute(
            select(Allocation.item_id, func.sum(Allocation.quantity)).group_by(Allocation.item_id)
        ).all()
    )
    rows = db.execute(
        select(Allocation, Item, Entry, Printing)
        .join(Item, Item.id == Allocation.item_id)
        .join(Entry, Entry.id == Allocation.entry_id)
        .join(Printing, Printing.id == Item.printing_id)
        .where(Allocation.deck_id == deck_id)
    ).all()
    result = []
    for alloc, item, entry, printing in rows:
        conflict = (
            totals[alloc.item_id] > item.quantity
            or entry.quantity == 0
            or entry.zone == "maybe"
            or printing.card_id != entry.card_id
        )
        result.append(
            {
                "id": alloc.id,
                "entry_id": alloc.entry_id,
                "card_id": entry.card_id,
                "item_id": item.id,
                "quantity": alloc.quantity,
                "owned_quantity": item.quantity,
                "printing_id": printing.id,
                "set_name": printing.data.get("set_name", printing.set_code),
                "number": printing.collector_number,
                "language": item.language,
                "condition": item.condition,
                "finish": item.finish,
                "folder": item.folder,
                "image": image(printing.data),
                "name": printing.data["name"],
                "zone": entry.zone,
                "conflict": conflict,
            }
        )
    return result


def analysis(entries, include_lands=False):
    active = [e for e in entries if e["zone"] in ("main", "commander")]
    curve = Counter({str(i): 0 for i in range(7)})
    curve["7+"] = 0
    types, colors, identities = Counter(), Counter(), Counter()
    values = []
    estimate = owned_value = missing_value = 0.0
    unknown = missing = blocked = priced = 0
    for e in active:
        qty = e["quantity"]
        land = "Land" in e["types"]
        if include_lands or not land:
            values.extend([e["cmc"]] * qty)
            curve["7+" if e["cmc"] >= 7 else str(int(e["cmc"]))] += qty
        for t in e["types"]:
            types[t] += qty
        for c in e["colors"] or ["C"]:
            colors[c] += qty
        for c in e["identity"] or ["C"]:
            identities[c] += qty
    for e in (row for row in entries if row["zone"] != "maybe"):
        qty = e["quantity"]
        missing += e["missing"]
        blocked += e["blocked"]
        if e["price"] is None:
            unknown += qty
        else:
            priced += qty
            estimate += qty * e["price"]
            owned_value += e.get("owned_portion", min(qty, e["stock"]["owned"])) * e["price"]
            missing_value += e["missing"] * e["price"]
    return {
        "count": sum(e["quantity"] for e in active),
        "lands": sum(e["quantity"] for e in active if "Land" in e["types"]),
        "average_mana": round(statistics.mean(values), 2) if values else 0,
        "median_mana": statistics.median(values) if values else 0,
        "curve": dict(curve),
        "types": dict(types),
        "colors": dict(colors),
        "identity": dict(identities),
        "value": round(estimate, 2) if priced else None,
        "owned_value": round(owned_value, 2),
        "missing_value": round(missing_value, 2),
        "unknown_prices": unknown,
        "missing": missing,
        "basic_missing": sum(
            e.get("physical_missing", 0) for e in entries if e["zone"] != "maybe" and e["is_basic"]
        ),
        "assigned_elsewhere": blocked,
        "include_lands": include_lands,
    }


def view(db, deck, include_lands=False):
    stock = availability(db, deck.id)
    rows = db.execute(
        select(Entry, Card)
        .join(Card, Card.id == Entry.card_id)
        .where(Entry.deck_id == deck.id, Entry.quantity > 0)
        .order_by(Entry.zone, Card.name, Entry.id)
    ).all()
    quantities = Counter()
    for e, _ in rows:
        if e.zone != "maybe":
            quantities[e.card_id] += e.quantity
    entries = []
    for entry, card in rows:
        info = card_info(db, card, stock, entry.printing_id)
        qty = quantities[entry.card_id] if entry.zone != "maybe" else entry.quantity
        info.update(
            id=entry.id,
            zone=entry.zone,
            quantity=entry.quantity,
            category=entry.category,
            replacement_card_id=entry.replacement_card_id,
            needed=qty,
            missing=max(0, qty - info["stock"]["owned"]),
            blocked=max(0, min(qty, info["stock"]["owned"]) - info["stock"]["available"]),
            pending=max(0, qty - info["stock"]["assigned_here"]),
        )
        entries.append(info)
    # Attribute quantities once per Oracle ID for availability/value statistics.
    consumed = Counter()
    for e in entries:
        if e["zone"] == "maybe":
            continue
        before = consumed[e["card_id"]]
        consumed[e["card_id"]] += e["quantity"]
        e["owned_portion"] = min(consumed[e["card_id"]], e["stock"]["owned"]) - min(
            before, e["stock"]["owned"]
        )
        e["missing"] = max(0, consumed[e["card_id"]] - e["stock"]["owned"]) - max(
            0, before - e["stock"]["owned"]
        )
        e["blocked"] = max(
            0, min(consumed[e["card_id"]], e["stock"]["owned"]) - e["stock"]["available"]
        ) - max(0, min(before, e["stock"]["owned"]) - e["stock"]["available"])
    allocations = allocation_rows(db, deck.id)
    for e in entries:
        e["physical_missing"] = e["missing"]
        if e["is_basic"]:
            e["missing"] = 0
            e["blocked"] = 0
    allocated = Counter()
    for row in allocations:
        allocated[row["entry_id"]] += row["quantity"]
    complete = (
        any(e["zone"] != "maybe" for e in entries)
        and all(
            allocated[e["id"]] == e["quantity"]
            for e in entries
            if e["zone"] != "maybe" and not e["is_basic"]
        )
        and all(not a["conflict"] for a in allocations)
        and all(
            allocated[e["id"]] == e["quantity"]
            for e in entries
            if allocated[e["id"]] and not e["is_basic"]
        )
    )
    physical_conflict = (
        any(a["conflict"] for a in allocations)
        or any(allocated[e["id"]] > e["quantity"] for e in entries)
        or deck.status == "assembled"
        and not complete
    )
    state = "conflict" if physical_conflict else deck.status
    commander = next((e for e in entries if e["zone"] == "commander"), None)
    cover = db.get(Printing, deck.cover_id) if deck.cover_id else None
    cover_image = (
        image(cover.data)
        if cover
        else commander["image"]
        if deck.format == "commander" and commander
        else next((e["image"] for e in entries if e["zone"] == "main"), None)
    )
    required = sum(quantities.values())
    owned_count = sum(
        min(qty, stock.get(id, empty_availability())["owned"]) for id, qty in quantities.items()
    )
    completion_required = sum(
        e["quantity"] for e in entries if e["zone"] != "maybe" and not e["is_basic"]
    )
    completion_owned = sum(
        e["owned_portion"] for e in entries if e["zone"] != "maybe" and not e["is_basic"]
    )
    collection_complete = bool(required) and completion_owned == completion_required
    completion_percent = (
        round(completion_owned / completion_required * 100)
        if completion_required
        else 100
        if required
        else 0
    )
    return {
        "id": deck.id,
        "name": deck.name,
        "format": deck.format,
        "description": deck.description,
        "status": state,
        "stored_status": deck.status,
        "archived": deck.archived,
        "cover_id": deck.cover_id,
        "cover_image": cover_image,
        "revision": deck.revision,
        "created_at": deck.created_at,
        "updated_at": deck.updated_at,
        "settings": deck.settings,
        "entries": entries,
        "allocations": allocations,
        "physical_conflict": physical_conflict,
        "complete_allocation": complete,
        "validation": validate(deck.format, entries),
        "analysis": analysis(entries, include_lands),
        "main_count": sum(e["quantity"] for e in entries if e["zone"] == "main"),
        "required": required,
        "owned_count": owned_count,
        "collection_complete": collection_complete,
        "want_list_id": db.scalar(select(WantList.id).where(WantList.source_deck_id == deck.id)),
        "availability_percent": completion_percent
        if collection_complete
        else min(99, completion_percent),
    }


def create(db, request):
    if request.format not in FORMATS:
        raise HTTPException(422, "Formato no reconocido.")
    if not request.name.strip():
        raise HTTPException(422, "El nombre no puede estar vacío.")
    deck = Deck(
        id=str(uuid4()),
        name=request.name.strip(),
        format=request.format,
        description=request.description,
    )
    db.add(deck)
    db.flush()
    return deck


def apply_save(db, deck, request):
    check_revision(deck, request.revision)
    if request.format not in FORMATS:
        raise HTTPException(422, "Formato no reconocido.")
    if not request.name.strip():
        raise HTTPException(422, "El nombre no puede estar vacío.")
    if request.status == "assembled" and deck.status != "assembled":
        raise HTTPException(409, "Para marcar como montado, asigna primero las copias físicas.")
    existing = {
        (e.card_id, e.zone): e for e in db.scalars(select(Entry).where(Entry.deck_id == deck.id))
    }
    combined = {}
    for entry in request.entries:
        key = (entry.card_id, entry.zone)
        if key in combined:
            raise HTTPException(
                422, "La misma carta y zona aparecen repetidas; combina sus cantidades."
            )
        card = db.get(Card, entry.card_id)
        if not card:
            raise HTTPException(
                422, "Hay una carta sin metadatos. Resuélvela en el catálogo antes de añadirla."
            )
        if entry.printing_id:
            p = db.get(Printing, entry.printing_id)
            if not p or p.card_id != entry.card_id:
                raise HTTPException(422, "La impresión preferida no corresponde a esta carta.")
        combined[key] = entry
    if request.cover_id and not db.get(Printing, request.cover_id):
        raise HTTPException(422, "Portada no encontrada.")
    for key, e in existing.items():
        if key not in combined:
            e.quantity = 0
    for key, e in combined.items():
        target = existing.get(key)
        if not target:
            target = Entry(
                id=str(uuid4()),
                deck_id=deck.id,
                card_id=e.card_id,
                zone=e.zone,
                quantity=e.quantity,
            )
            db.add(target)
        target.quantity, target.printing_id, target.category = e.quantity, e.printing_id, e.category
        target.replacement_card_id = (
            e.replacement_card_id
            if e.zone == "maybe"
            and e.replacement_card_id != e.card_id
            and any(
                card_id == e.replacement_card_id and zone != "maybe" for card_id, zone in combined
            )
            else None
        )
    deck.name, deck.format, deck.description, deck.status, deck.cover_id = (
        request.name.strip(),
        request.format,
        request.description,
        request.status,
        request.cover_id,
    )
    # Store only supported editor preferences; no arbitrary nested configuration.
    deck.settings = {
        k: v
        for k, v in request.settings.items()
        if k in ("layout", "grouping", "split") and isinstance(v, (str, int, float))
    }
    deck.revision += 1
    deck.updated_at = now()
    db.flush()
    from backend.services.wants import sync_deck_wants

    sync_deck_wants(db, [deck.id])


def save_allocations(db, deck, request):
    check_revision(deck, request.revision)
    if deck.archived:
        raise HTTPException(409, "Desarchiva el mazo antes de asignar copias.")
    entries = {
        e.id: e
        for e in db.scalars(
            select(Entry).where(Entry.deck_id == deck.id, Entry.quantity > 0, Entry.zone != "maybe")
        )
    }
    others = dict(
        db.execute(
            select(Allocation.item_id, func.sum(Allocation.quantity))
            .where(Allocation.deck_id != deck.id)
            .group_by(Allocation.item_id)
        ).all()
    )
    used, entry_used = Counter(), Counter()
    keys = set()
    for row in request.allocations:
        if (row.entry_id, row.item_id) in keys:
            raise HTTPException(422, "Asignación duplicada.")
        keys.add((row.entry_id, row.item_id))
        entry = entries.get(row.entry_id)
        item = db.get(Item, row.item_id)
        if not entry or not item or db.get(Printing, item.printing_id).card_id != entry.card_id:
            raise HTTPException(422, "La copia física no corresponde a la carta o zona elegida.")
        used[item.id] += row.quantity
        entry_used[entry.id] += row.quantity
        if used[item.id] + others.get(item.id, 0) > item.quantity:
            raise HTTPException(
                409,
                "No quedan suficientes copias de esa impresión: otro mazo las tiene asignadas o cambió el inventario.",
            )
        if entry_used[entry.id] > entry.quantity:
            raise HTTPException(422, "No puedes asignar más copias que las incluidas en la lista.")
    if request.assemble and (
        not entries
        or any(
            entry_used[id] != e.quantity
            for id, e in entries.items()
            if not is_basic(db.get(Card, e.card_id).data)
        )
    ):
        raise HTTPException(
            409,
            "Faltan copias disponibles para montar el mazo. Las tierras básicas no requieren reserva.",
        )
    db.execute(delete(Allocation).where(Allocation.deck_id == deck.id))
    db.add_all(
        [
            Allocation(
                id=str(uuid4()),
                deck_id=deck.id,
                entry_id=row.entry_id,
                item_id=row.item_id,
                quantity=row.quantity,
            )
            for row in request.allocations
        ]
    )
    deck.status = "assembled" if request.assemble else "building"
    deck.revision += 1
    deck.updated_at = now()
    db.flush()


def physical_options(db, deck):
    others = dict(
        db.execute(
            select(Allocation.item_id, func.sum(Allocation.quantity))
            .where(Allocation.deck_id != deck.id)
            .group_by(Allocation.item_id)
        ).all()
    )
    ids = list(
        db.scalars(
            select(Entry.card_id).where(
                Entry.deck_id == deck.id, Entry.quantity > 0, Entry.zone != "maybe"
            )
        )
    )
    rows = db.execute(
        select(Item, Printing)
        .join(Printing, Printing.id == Item.printing_id)
        .where(Printing.card_id.in_(ids), Item.quantity > 0)
        .order_by(Printing.set_code, Item.id)
    ).all()
    return [
        {
            "item_id": i.id,
            "card_id": p.card_id,
            "printing_id": p.id,
            "image": image(p.data),
            "set_name": p.data.get("set_name", p.set_code),
            "number": p.collector_number,
            "quantity": i.quantity,
            "free_for_deck": max(0, i.quantity - others.get(i.id, 0)),
            "language": i.language,
            "finish": i.finish,
            "condition": i.condition,
            "folder": i.folder,
        }
        for i, p in rows
    ]


def snapshot(db, deck, name):
    data = view(db, deck)
    payload = {k: data[k] for k in ("name", "format", "description", "cover_id", "settings")}
    payload["status"] = "building"
    payload["entries"] = [
        {
            k: e[k]
            for k in (
                "card_id",
                "zone",
                "quantity",
                "printing_id",
                "category",
                "replacement_card_id",
            )
        }
        for e in data["entries"]
    ]
    version = DeckVersion(id=str(uuid4()), deck_id=deck.id, name=name, data=payload)
    db.add(version)
    db.flush()
    return version


def export_text(db, deck, arena=False):
    data = view(db, deck)
    if arena and deck.format in ("commander", "custom"):
        raise HTTPException(
            422,
            "La exportación estilo Arena se ofrece para formatos construidos; usa la genérica para este mazo.",
        )
    lines = [] if arena else [f"# {deck.name}"]
    for zone, label in [
        ("commander", "Commander"),
        ("main", "Deck"),
        ("side", "Sideboard"),
        ("maybe", "Maybeboard"),
    ]:
        rows = [e for e in data["entries"] if e["zone"] == zone]
        if arena and zone == "maybe":
            continue
        if rows:
            lines += ["", label]
            for e in rows:
                p = db.get(Printing, e["printing_id"]) if e["printing_id"] else None
                suffix = f" ({p.set_code.upper()}) {p.collector_number}" if p else ""
                lines.append(f"{e['quantity']} {e['name']}{suffix}")
    return "\n".join(lines).strip() + "\n"
