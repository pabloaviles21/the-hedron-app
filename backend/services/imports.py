import asyncio
import hashlib
import json
import sqlite3
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select

from backend.database import DATA, DB
from backend.models import CollectionItem as Item
from backend.models import Import, Printing
from backend.services.manabox import counts, item_key, parse_csv
from backend.services.scryfall import scryfall

# One local server process is supported; serialize all inventory/metadata writers.
write_lock = asyncio.Lock()


def inventory(db):
    return [
        {
            k: getattr(i, k)
            for k in (
                "printing_id",
                "quantity",
                "language",
                "condition",
                "finish",
                "folder",
                "extra",
                "manual_quantity",
                "id",
            )
        }
        for i in db.scalars(select(Item).where(Item.quantity > 0))
    ]


def fingerprint(items):
    manual = {item_key(i): i.get("manual_quantity", 0) for i in items}
    return hashlib.sha256(
        json.dumps(
            sorted((list(k), v, manual.get(k, 0)) for k, v in counts(items).items()),
            ensure_ascii=True,
        ).encode()
    ).hexdigest()


async def preview(
    db, content, filename, mode, mapping, folders, include_lists=False, cache_only=False
):
    parsed = parse_csv(content, mapping)
    if include_lists:
        parsed["rows"] += parsed["excluded"]
        parsed["excluded"] = []
    candidates = [row for row in parsed["rows"] if not folders or row["folder"] in folders]
    resolved, resolution_errors, resolution = await scryfall.resolve_many(
        candidates, db, cache_only=cache_only
    )
    rows, unresolved = [], []
    fallback = {}
    for row in candidates:
        try:
            if row.get("scryfall_id"):
                if row["scryfall_id"] in resolution_errors:
                    raise ValueError(resolution_errors[row["scryfall_id"]])
                printing_id = resolved[row["scryfall_id"]]
            else:
                key = (row["set_code"], row["collector_number"], row["name"])
                if key not in fallback:
                    try:
                        fallback[key] = (await scryfall.resolve(row, db, cache_only=cache_only)).id
                    except ValueError as exc:
                        fallback[key] = exc
                if isinstance(fallback[key], ValueError):
                    raise fallback[key]
                printing_id = fallback[key]
            rows.append(
                {
                    **{
                        k: row[k]
                        for k in (
                            "quantity",
                            "language",
                            "condition",
                            "finish",
                            "folder",
                            "extra",
                        )
                    },
                    "printing_id": printing_id,
                }
            )
        except ValueError as exc:
            unresolved.append({"line": row["line"], "name": row["name"], "error": str(exc)})
    old = inventory(db)
    scope = folders or sorted({r["folder"] for r in rows})
    before = counts([i for i in old if mode == "full" or i["folder"] in scope])
    after = counts(rows)
    preserved = {
        item_key(i): i["manual_quantity"]
        for i in old
        if i["manual_quantity"] > 0
        and (mode == "full" or i["folder"] in scope)
        and item_key(i) not in after
    }
    after.update(preserved)
    overlaps = []
    for item in old:
        if item_key(item) not in preserved:
            continue
        matches = [r for r in rows if r["printing_id"] == item["printing_id"]]
        if not matches:
            continue
        printing = db.get(Printing, item["printing_id"])
        overlaps.append(
            {
                "item_id": item["id"],
                "printing_id": item["printing_id"],
                "name": printing.data.get("flavor_name") or printing.data["name"],
                "manual_quantity": item["manual_quantity"],
                "language": item["language"],
                "folder": item["folder"],
                "finish": item["finish"],
                "condition": item["condition"],
                "csv_quantity": sum(r["quantity"] for r in matches),
                "matches": [
                    {k: r[k] for k in ("language", "folder", "finish", "condition", "quantity")}
                    for r in matches
                ],
            }
        )
    summary = {
        "manual_overlaps": overlaps,
        "recognized_rows": len(rows),
        "recognized_copies": sum(r["quantity"] for r in rows),
        "preserved_manual_copies": sum(preserved.values()),
        "preserved_manual_records": len(preserved),
        "new_copies": sum((after - before).values()),
        "removed_copies": sum((before - after).values()),
        "modified_quantities": sum(
            1 for k in before.keys() & after.keys() if before[k] != after[k]
        ),
        "errors": parsed["errors"],
        "unresolved": unresolved,
        "excluded": [
            {"line": r["line"], "folder": r["folder"], "name": r["name"]}
            for r in parsed["excluded"]
        ],
        "columns": parsed["columns"],
        "mapping": parsed["mapping"],
        "folders": scope,
        "resolution": resolution,
    }
    token = str(uuid4())
    (DATA / "imports").mkdir(exist_ok=True)
    (DATA / "imports" / (token + ".csv")).write_bytes(content)
    payload = {
        "rows": rows,
        "summary": summary,
        "fingerprint": fingerprint(old),
        "policy": "reconcile-manual-v2",
    }
    db.add(
        Import(
            id=token,
            filename=Path(filename or "collection.csv").name,
            mode=mode,
            status="preview",
            data=payload,
        )
    )
    db.commit()
    return {
        "id": token,
        **summary,
        "can_confirm": bool(rows or mode == "partial" and folders)
        and not parsed["errors"]
        and not unresolved,
    }


def confirm(db, request):
    record = db.get(Import, request.id)
    if not record:
        raise HTTPException(404, "Previsualización no encontrada.")
    if record.status == "confirmed":
        return {"status": "confirmed", "id": record.id}
    payload = record.data
    if payload.get("policy") != "reconcile-manual-v2":
        raise HTTPException(
            409,
            "La política de importación ha cambiado. Genera una nueva previsualización para revisar las altas manuales conservadas.",
        )
    summary = payload["summary"]
    if summary["errors"] or summary["unresolved"]:
        raise HTTPException(409, "Resuelve todas las filas con errores antes de importar.")
    if fingerprint(inventory(db)) != payload["fingerprint"]:
        raise HTTPException(409, "El inventario cambió. Genera una nueva previsualización.")
    overlaps = {o["item_id"]: o for o in summary["manual_overlaps"]}
    choices = request.manual_reconciliation
    if choices.keys() != overlaps.keys():
        raise HTTPException(
            409,
            "Revisa las coincidencias con altas manuales: indica cuáles ya están incluidas en ManaBox y cuáles son copias adicionales.",
        )
    capacity = counts(payload["rows"])
    # Exact matches already absorb their own manual quantities; don't reuse that capacity.
    for item in inventory(db):
        key = item_key(item)
        if key in capacity:
            capacity[key] -= min(capacity[key], item["manual_quantity"])
    available = {}
    for key, quantity in capacity.items():
        available[key[0]] = available.get(key[0], 0) + quantity
    for item_id, quantity in choices.items():
        overlap = overlaps[item_id]
        printing_id = overlap["printing_id"]
        if (
            quantity < 0
            or quantity > overlap["manual_quantity"]
            or quantity > available.get(printing_id, 0)
        ):
            raise HTTPException(
                422,
                "La cantidad ya incluida supera las copias manuales o las disponibles en el CSV para esa impresión.",
            )
        available[printing_id] -= quantity
    if not payload["rows"] and (record.mode == "full" or not request.allow_empty_scope):
        raise HTTPException(
            409,
            "Importación vacía bloqueada. Para vaciar carpetas seleccionadas, confirma expresamente esa operación.",
        )
    backup_dir = DATA / "backups"
    backup_dir.mkdir(exist_ok=True)
    # SQLite backup API includes committed WAL data in a consistent snapshot.
    with (
        sqlite3.connect(DB) as source,
        sqlite3.connect(backup_dir / (record.id + ".db")) as target,
    ):
        source.backup(target)
    aggregated = {}
    for row in payload["rows"]:
        key = item_key(row)
        if key not in aggregated:
            aggregated[key] = dict(row)
        else:
            aggregated[key]["quantity"] += row["quantity"]
    # Keep stable inventory IDs. Zero-quantity historical rows preserve physical
    # reservations after a removal and make conflicts visible instead of deleting them.
    existing = {
        item_key(
            {
                k: getattr(item, k)
                for k in ("printing_id", "language", "condition", "finish", "folder")
            }
        ): item
        for item in db.scalars(select(Item))
    }
    for key, item in existing.items():
        if (record.mode == "full" or item.folder in summary["folders"]) and key not in aggregated:
            item.manual_quantity -= choices.get(item.id, 0)
            item.quantity = item.manual_quantity
    for key, row in aggregated.items():
        if key in existing:
            existing[key].quantity = row["quantity"]
            existing[key].manual_quantity = 0
            existing[key].extra = row["extra"]
        else:
            db.add(Item(**row))
    record.status = "confirmed"
    summary = {
        **summary,
        "reconciled_manual_copies": sum(choices.values()),
        "removed_copies": summary["removed_copies"] + sum(choices.values()),
        "preserved_manual_copies": summary["preserved_manual_copies"] - sum(choices.values()),
    }
    # Keep compact history after confirmation, not a duplicate of the inventory.
    record.data = {"summary": summary, "manual_reconciliation": choices}
    from backend.services.wants import sync_deck_wants

    sync_deck_wants(db)
    db.commit()
    return {"status": "confirmed", "id": record.id}
