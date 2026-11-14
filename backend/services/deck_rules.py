"""Construction rules from CR 100.2/100.4, 702.124 and 903; legality from cached Scryfall."""

import re
from collections import Counter

FORMATS = {
    "commander": {
        "name": "Commander",
        "minimum": 100,
        "maximum": 100,
        "sideboard": 0,
        "copies": 1,
        "commanders": True,
    },
    **{
        key: {
            "name": name,
            "minimum": 60,
            "maximum": None,
            "sideboard": 15,
            "copies": 4,
            "commanders": False,
        }
        for key, name in [
            ("standard", "Standard"),
            ("pioneer", "Pioneer"),
            ("modern", "Modern"),
            ("legacy", "Legacy"),
            ("vintage", "Vintage"),
            ("pauper", "Pauper"),
        ]
    },
    "custom": {
        "name": "Personalizado",
        "minimum": 0,
        "maximum": None,
        "sideboard": None,
        "copies": None,
        "commanders": False,
    },
}
TYPE_PRIORITY = [
    "Creature",
    "Planeswalker",
    "Battle",
    "Artifact",
    "Enchantment",
    "Instant",
    "Sorcery",
    "Land",
]


def front(card):
    return (card.get("card_faces") or [card])[0]


def oracle(card):
    return "\n".join(f.get("oracle_text", "") for f in card.get("card_faces", [])) or card.get(
        "oracle_text", ""
    )


def eligible_commander(card):
    face = front(card)
    line = face.get("type_line", "")
    return (
        "Legendary" in line.split("—")[0].split() and "Creature" in line.split("—")[0].split()
    ) or "can be your commander" in face.get("oracle_text", "").lower()


def commander_pair(a, b):
    ta, tb = oracle(a), oracle(b)
    # Background is an explicitly permitted second commander, not a valid lone commander.
    for main, other in [(a, b), (b, a)]:
        if (
            eligible_commander(main)
            and "choose a background" in oracle(main).lower()
            and "Legendary" in front(other).get("type_line", "")
            and "Background" in front(other).get("type_line", "")
        ):
            return True
        if eligible_commander(main) and "doctor's companion" in oracle(main).lower():
            line = front(other).get("type_line", "")
            if eligible_commander(other) and line.partition("—")[2].strip() == "Time Lord Doctor":
                return True
    if not eligible_commander(a) or not eligible_commander(b):
        return False
    if re.search(
        r"Partner with " + re.escape(b["name"]) + r"(?:\s*\(|\s*$)", ta, re.I
    ) and re.search(r"Partner with " + re.escape(a["name"]) + r"(?:\s*\(|\s*$)", tb, re.I):
        return True
    if all(re.search(r"^Partner(?:\s*\(|\s*$)", t, re.M) for t in [ta, tb]):
        return True
    if all("Friends forever" in t for t in [ta, tb]):
        return True
    if any("Partner—" in t or "Partner —" in t or "partner—" in t.lower() for t in [ta, tb]):
        return None
    return False


def copy_limit(card, default):
    if "Basic" in front(card).get("type_line", "").split("—")[0].split():
        return None, False
    text = oracle(card)
    if re.search(r"a deck can have any number of cards named", text, re.I):
        return None, False
    match = re.search(r"a deck can have (?:up to|only) (\w+) cards? named", text, re.I)
    if match:
        number = {
            "one": 1,
            "two": 2,
            "three": 3,
            "four": 4,
            "five": 5,
            "six": 6,
            "seven": 7,
            "eight": 8,
            "nine": 9,
            "ten": 10,
            "eleven": 11,
            "twelve": 12,
        }.get(match[1].lower())
        if match[1].isdigit():
            number = int(match[1])
        return number, number is None
    return default, "a deck can have" in text.lower()


def validate(format, entries):
    rules = FORMATS[format]
    active = [e for e in entries if e["zone"] != "maybe"]
    errors, warnings = [], []

    def issue(target, code, message, card_id=None):
        target.append({"code": code, "message": message, "card_id": card_id})

    commanders = [e for e in active if e["zone"] == "commander"]
    if rules["commanders"]:
        if not commanders:
            issue(errors, "commander_missing", "Selecciona un comandante.")
        if len(commanders) > 2 or any(e["quantity"] != 1 for e in commanders):
            issue(
                errors,
                "commander_count",
                "Commander permite uno o dos comandantes compatibles, una copia de cada uno.",
            )
        if len(commanders) == 1 and not eligible_commander(commanders[0]["data"]):
            issue(
                errors,
                "commander_invalid",
                "La carta elegida no puede ser comandante por sí sola.",
                commanders[0]["card_id"],
            )
        if len(commanders) == 2:
            result = commander_pair(commanders[0]["data"], commanders[1]["data"])
            if result is False:
                issue(
                    errors,
                    "commander_pair",
                    "Estos comandantes no tienen una regla que permita usarlos juntos.",
                )
            elif result is None:
                issue(
                    warnings,
                    "commander_special",
                    "La variante de Partner requiere revisión manual; no se garantiza la compatibilidad.",
                )
    elif commanders:
        issue(errors, "commander_zone", "Este formato no utiliza zona de comandante.")
    identity = set(c for e in commanders for c in e["data"].get("color_identity", []))
    count = sum(e["quantity"] for e in active if e["zone"] in ("main", "commander"))
    side = sum(e["quantity"] for e in active if e["zone"] == "side")
    minimum = rules["minimum"]
    if count < minimum or rules["maximum"] is not None and count > rules["maximum"]:
        issue(
            errors,
            "size",
            f"Tamaño: {count} cartas; se requieren "
            + (
                f"exactamente {minimum}." if rules["maximum"] == minimum else f"al menos {minimum}."
            ),
        )
    if rules["sideboard"] is not None and side > rules["sideboard"]:
        issue(errors, "sideboard", f"El sideboard admite como máximo {rules['sideboard']} cartas.")
    quantities = Counter()
    # Scryfall records interchangeable printed names as flavor_name; Oracle ID is canonical.
    for entry in active:
        quantities[entry["card_id"]] += entry["quantity"]
    seen = set()
    for entry in active:
        card, id = entry["data"], entry["card_id"]
        if id in seen:
            continue
        seen.add(id)
        legality = card.get("legalities", {}).get(format)
        if format != "custom":
            if legality in ("not_legal", "banned"):
                issue(
                    errors,
                    "legality",
                    f"{card['name']}: {'prohibida' if legality == 'banned' else 'no legal'} en {rules['name']}.",
                    id,
                )
            elif legality not in ("legal", "restricted"):
                issue(warnings, "unknown_legality", f"{card['name']}: legalidad no disponible.", id)
        limit, unknown = copy_limit(card, rules["copies"])
        if legality == "restricted":
            limit = 1 if limit is None else min(1, limit)
        if limit is not None and quantities[id] > limit:
            issue(
                errors,
                "copies",
                f"{card['name']}: {quantities[id]} copias; máximo {limit} entre las zonas de juego.",
                id,
            )
        if unknown:
            issue(
                warnings,
                "copy_exception",
                f"{card['name']}: restricción especial de copias pendiente de revisar.",
                id,
            )
        if (
            format == "commander"
            and commanders
            and not set(card.get("color_identity", [])).issubset(identity)
        ):
            issue(
                errors, "identity", f"{card['name']}: identidad incompatible con el comandante.", id
            )
        if (
            card.get("layout") in ("meld", "reversible_card")
            or card.get("all_parts")
            and "interchangeable" in oracle(card).lower()
        ):
            issue(
                warnings,
                "special_layout",
                f"{card['name']}: revisa las particularidades de esta carta.",
                id,
            )
        if any(
            word in oracle(card).lower()
            for word in ["companion —", "companion—", "start the game with", "minimum deck size is"]
        ):
            issue(
                warnings,
                "special_construction",
                f"{card['name']}: condición adicional que requiere revisión manual.",
                id,
            )
    if format == "custom":
        issue(
            warnings,
            "custom_rules",
            "Formato personalizado: no se certifican restricciones de construcción ni legalidad.",
        )
    return {
        "status": "invalid" if errors else "review" if warnings else "valid",
        "errors": errors,
        "warnings": warnings,
        "identity": sorted(identity),
        "count": count,
        "sideboard": side,
        "rules_source": "CR 100.2, 100.4, 702.124, 903 · 2026-11-06; legalidades en caché de Scryfall",
    }
