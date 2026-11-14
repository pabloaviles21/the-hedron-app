import csv
import io
import re
import unicodedata
from collections import Counter

ALIASES = {
    "name": ["name", "card name", "nombre"],
    "quantity": ["quantity", "qty", "cantidad", "count"],
    "scryfall_id": ["scryfall id", "scryfall_id"],
    "set_code": ["set code", "edition code", "codigo de expansion"],
    "collector_number": ["collector number", "card number", "numero de coleccion"],
    "language": ["language", "idioma"],
    "condition": ["condition", "condicion"],
    "finish": ["foil", "finish", "acabado"],
    "folder": ["binder name", "folder", "binder", "carpeta"],
    "folder_type": ["binder type", "list type", "tipo de carpeta"],
}


def normalized(value):
    return re.sub(
        r"[\s_\-]+",
        " ",
        "".join(
            c
            for c in unicodedata.normalize("NFD", value.strip().lower())
            if not unicodedata.combining(c)
        ),
    )


def parse_csv(content, mapping=None):
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252")
    if not text.strip():
        raise ValueError("El CSV está vacío.")
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    headers = reader.fieldnames or []
    fields = {
        key: next((h for h in headers if normalized(h) in aliases), None)
        for key, aliases in ALIASES.items()
    }
    fields.update(mapping or {})
    if any(h and h not in headers for h in fields.values()):
        raise ValueError("La correspondencia contiene columnas inexistentes.")
    if not fields.get("quantity"):
        raise ValueError("No se encuentra la columna de cantidad. Configura la correspondencia.")
    rows, errors, excluded = [], [], []
    for line, raw in enumerate(reader, 2):
        if not any(raw.values()):
            continue
        try:
            row = {k: (raw.get(v) or "").strip() if v else "" for k, v in fields.items()}
            if not re.fullmatch(r"\d+", row["quantity"]) or not 0 < int(row["quantity"]) <= 1000000:
                raise ValueError("Cantidad: introduce un entero entre 1 y 1.000.000.")
            row["quantity"] = int(row["quantity"])
            row["set_code"] = row["set_code"].lower()
            row["scryfall_id"] = row["scryfall_id"].lower()
            row["finish"] = {
                "": "nonfoil",
                "normal": "nonfoil",
                "no": "nonfoil",
                "false": "nonfoil",
                "yes": "foil",
                "true": "foil",
            }.get(row["finish"].lower(), row["finish"].lower())
            row["folder"] = row["folder"] or "Sin carpeta"
            row["language"] = row["language"].lower() or "en"
            row["condition"] = row["condition"] or "unknown"
            row["line"] = line
            row["extra"] = raw
            if normalized(row["folder_type"]) in (
                "list",
                "wishlist",
                "deck",
                "mazo",
                "lista",
            ):
                excluded.append(row)
            else:
                rows.append(row)
        except (ValueError, TypeError) as exc:
            errors.append({"line": line, "error": str(exc)})
    return {
        "rows": rows,
        "errors": errors,
        "excluded": excluded,
        "columns": headers,
        "mapping": fields,
    }


def item_key(item):
    return tuple(item[k] for k in ("printing_id", "language", "condition", "finish", "folder"))


def counts(items):
    result = Counter()
    for item in items:
        result[item_key(item)] += item["quantity"]
    return result
