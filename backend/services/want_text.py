"""Text lists preserve printing and finish, independently of physical inventory."""

import re
from collections import Counter
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import func, or_, select

from backend.models import Printing, WantEntry
from backend.services import wants
from backend.services.deck_imports import parse_list
from backend.services.decks import printing_for
from backend.services.scryfall import scryfall, store


def check_printing(printing, finish):
    if not printing:
        raise ValueError("Impresión no encontrada.")
    if "games" in printing.data and "paper" not in printing.data["games"]:
        raise ValueError("Selecciona una impresión física.")
    if finish not in printing.data.get("finishes", ["nonfoil", "foil"]):
        raise ValueError("Esta impresión no tiene el acabado indicado.")


async def preview(db, text):
    finishes, cleaned = {}, []
    for line, value in enumerate(text.splitlines(), 1):
        suffix = re.search(r"\s+(?:\[(nonfoil|foil|etched)\]|(\*F\*))\s*$", value, re.I)
        if suffix:
            finishes[line] = (suffix[1] or "foil").lower()
            value = value[: suffix.start()]
        cleaned.append(value)
    rows, errors = parse_list("\n".join(cleaned))
    if len(rows) > 500:
        raise HTTPException(422, "Importa como máximo 500 líneas cada vez.")
    combined, resolved = {}, {}
    for row in rows:
        key = (row["name"], row["set_code"], row["collector_number"])
        try:
            if key not in resolved:
                if row["set_code"]:
                    printing = await scryfall.resolve(row, db)
                else:
                    choices = list(
                        db.scalars(
                            select(Printing).where(
                                or_(
                                    func.lower(Printing.data["name"].as_string())
                                    == row["name"].lower(),
                                    func.lower(Printing.data["printed_name"].as_string())
                                    == row["name"].lower(),
                                    func.lower(Printing.data["flavor_name"].as_string())
                                    == row["name"].lower(),
                                )
                            )
                        )
                    )
                    ids = {p.card_id for p in choices}
                    if len(ids) > 1:
                        raise ValueError("Nombre ambiguo: añade expansión y número de colección.")
                    printing = (
                        printing_for(db, choices[0].card_id, None)
                        if choices
                        else store(
                            db, await scryfall.request("/cards/named", {"exact": row["name"]})
                        )
                    )
                resolved[key] = printing
            printing = resolved[key]
            finish = finishes.get(row["line"])
            available = printing.data.get("finishes", ["nonfoil", "foil"])
            finish = finish or (
                "nonfoil" if "nonfoil" in available else available[0] if available else "nonfoil"
            )
            check_printing(printing, finish)
            group = (printing.id, finish)
            if group not in combined:
                unit = wants.price(printing.data, finish)
                combined[group] = {
                    "printing_id": printing.id,
                    "finish": finish,
                    "quantity": 0,
                    "name": printing.data.get("flavor_name") or printing.data["name"],
                    "set_code": printing.set_code,
                    "number": printing.collector_number,
                    "unit_price": float(unit) if unit is not None else None,
                }
            combined[group]["quantity"] += row["quantity"]
            if combined[group]["quantity"] > 1000:
                raise ValueError(
                    "Las líneas repetidas superan 1000 copias por impresión y acabado."
                )
        except ValueError as exc:
            errors.append({"line": row["line"], "error": str(exc)})
    db.commit()  # Metadata only. The list is changed by explicit confirmation.
    entries = list(combined.values())
    return {
        "entries": entries,
        "errors": errors,
        "can_confirm": bool(entries) and not errors,
        "copies": sum(e["quantity"] for e in entries),
    }


def confirm(db, want, entries):
    combined = Counter()
    for entry in entries:
        printing = db.get(Printing, entry.printing_id)
        try:
            check_printing(printing, entry.finish)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        combined[(entry.printing_id, entry.finish)] += entry.quantity
    existing = {
        (e.printing_id, e.finish): e
        for e in db.scalars(select(WantEntry).where(WantEntry.list_id == want.id))
    }
    for key, quantity in combined.items():
        if quantity + (existing[key].quantity if key in existing else 0) > 1000:
            raise HTTPException(
                422,
                "El máximo es de 1000 copias por impresión y acabado, incluyendo las de la lista.",
            )
    for key, quantity in combined.items():
        if key in existing:
            existing[key].quantity += quantity
        else:
            db.add(
                WantEntry(
                    id=str(uuid4()),
                    list_id=want.id,
                    card_id=db.get(Printing, key[0]).card_id,
                    printing_id=key[0],
                    finish=key[1],
                    quantity=quantity,
                )
            )
    wants.changed(want)
    db.commit()
    return wants.view(db, want)


def export(db, want):
    lines = ["# " + want.name.replace("\n", " ").replace("\r", " ")]
    for entry in wants.view(db, want)["items"]:
        printing = db.get(Printing, entry["printing_id"]) if entry["printing_id"] else None
        if not printing:
            raise HTTPException(
                409, "Faltan metadatos de alguna impresión. Actualiza la lista antes de exportar."
            )
        lines.append(
            f"{entry['quantity']} {printing.data['name']} ({printing.set_code.upper()}) {printing.collector_number} [{entry['finish']}]"
        )
    return "\n".join(lines) + "\n"
