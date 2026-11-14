import re
from uuid import uuid4

from sqlalchemy import func, select

from backend.models import Card, DeckImport, Printing
from backend.services.scryfall import scryfall, store

HEADERS = {
    "commander": "commander",
    "comandante": "commander",
    "deck": "main",
    "mainboard": "main",
    "main": "main",
    "mazo": "main",
    "sideboard": "side",
    "side": "side",
    "maybeboard": "maybe",
    "maybe": "maybe",
}


def parse_list(text):
    rows, errors = [], []
    zone = "main"
    for line, original in enumerate(text.splitlines(), 1):
        value = original.strip().lstrip("\ufeff")
        if not value or value.startswith("#"):
            continue
        header = value.strip("[]").removeprefix("//").strip().lower().rstrip(":")
        if header in HEADERS:
            zone = HEADERS[header]
            continue
        if value.startswith("//"):
            continue
        if header in ("companion", "commanders", "signature spell"):
            errors.append(
                {
                    "line": line,
                    "error": "Zona no soportada: indica Commander, Deck, Sideboard o Maybeboard explícitamente.",
                }
            )
            continue
        quantity = re.match(r"^(\d+)\s*x?\s+(.+)$", value)
        count = int(quantity[1]) if quantity else 1
        name = quantity[2].strip() if quantity else value
        if not 1 <= count <= 1000:
            errors.append({"line": line, "error": "Cantidad fuera del rango 1–1000."})
            continue
        suffix = re.match(r"^(.*?)\s+\(([A-Za-z0-9]+)\)\s+([^\s]+)\s*$", name)
        row = {
            "line": line,
            "name": suffix[1] if suffix else name,
            "quantity": count,
            "zone": zone,
            "set_code": suffix[2].lower() if suffix else "",
            "collector_number": suffix[3] if suffix else "",
        }
        if re.match(r"^[-+]\d+\s", name):
            errors.append({"line": line, "error": "Cantidad negativa no permitida."})
            continue
        rows.append(row)
    if not rows and not errors:
        errors.append({"line": 0, "error": "La lista está vacía."})
    return rows, errors


async def preview(db, text, resolutions):
    rows, errors = parse_list(text)
    entries = []
    resolved = {}
    offline = False
    for row in rows:
        key = (
            row["name"],
            row["set_code"],
            row["collector_number"],
            resolutions.get(str(row["line"])),
        )
        if key not in resolved:
            try:
                chosen = resolutions.get(str(row["line"]))
                if chosen:
                    card = db.get(Card, chosen)
                    if not card:
                        raise ValueError(
                            "El identificador seleccionado no está en el catálogo local."
                        )
                    p = db.scalar(
                        select(Printing)
                        .where(Printing.card_id == card.id)
                        .order_by(Printing.id)
                        .limit(1)
                    )
                elif row["set_code"]:
                    p = await scryfall.resolve(row, db)
                    card = db.get(Card, p.card_id)
                else:
                    choices = list(
                        db.scalars(select(Card).where(func.lower(Card.name) == row["name"].lower()))
                    )
                    if len(choices) > 1:
                        resolved[key] = {
                            "error": "Nombre ambiguo: elige una carta o añade expansión y número.",
                            "choices": [{"id": c.id, "name": c.name} for c in choices],
                        }
                        errors.append({"line": row["line"], "name": row["name"], **resolved[key]})
                        continue
                    card = choices[0] if choices else None
                    if card:
                        p = db.scalar(
                            select(Printing)
                            .where(Printing.card_id == card.id)
                            .order_by(Printing.id)
                            .limit(1)
                        )
                    elif offline:
                        raise ValueError(
                            "Scryfall no disponible; corrige o reintenta la resolución cuando haya conexión."
                        )
                    else:
                        try:
                            p = store(
                                db, await scryfall.request("/cards/named", {"exact": row["name"]})
                            )
                            card = db.get(Card, p.card_id)
                        except ValueError as exc:
                            if "404" not in str(exc):
                                offline = True
                            raise
                resolved[key] = {
                    "card_id": card.id,
                    "printing_id": p.id if p else None,
                    "name": card.name,
                }
            except ValueError as exc:
                resolved[key] = {"error": str(exc)}
        result = resolved[key]
        if "error" in result:
            errors.append({"line": row["line"], "name": row["name"], **result})
        else:
            entries.append({**row, **result, "category": ""})
    combined = {}
    for entry in entries:
        key = (entry["card_id"], entry["zone"])
        if key not in combined:
            combined[key] = dict(entry)
        else:
            combined[key]["quantity"] += entry["quantity"]
    for entry in combined.values():
        if entry["quantity"] > 1000:
            errors.append(
                {"line": entry["line"], "error": "Las filas repetidas superan 1000 copias."}
            )
    result = {
        "entries": list(combined.values()),
        "errors": errors,
        "can_confirm": bool(entries) and not errors,
        "copies": sum(e["quantity"] for e in entries),
        "rows": len(entries),
    }
    token = DeckImport(id=str(uuid4()), data=result)
    db.add(token)
    db.commit()
    return {"token": token.id, **result}
