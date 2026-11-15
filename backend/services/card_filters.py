"""Shared Oracle/printing predicates for collection and deck catalogs."""

import unicodedata

from sqlalchemy import Float, and_, cast, exists, func, or_, select

TREATMENTS = ("borderless", "extendedart", "showcase", "full_art", "retro", "serialized")

BASIC_ALIASES = {
    "llanura": "Plains",
    "isla": "Island",
    "pantano": "Swamp",
    "montana": "Mountain",
    "bosque": "Forest",
    "yermos": "Wastes",
    "llanura nevada": "Snow-Covered Plains",
    "isla nevada": "Snow-Covered Island",
    "pantano nevado": "Snow-Covered Swamp",
    "montana nevada": "Snow-Covered Mountain",
    "bosque nevado": "Snow-Covered Forest",
    "llanuras": "Plains",
    "islas": "Island",
    "pantanos": "Swamp",
    "montanas": "Mountain",
    "bosques": "Forest",
    "yermo": "Wastes",
    "llanuras nevadas": "Snow-Covered Plains",
    "islas nevadas": "Snow-Covered Island",
    "pantanos nevados": "Snow-Covered Swamp",
    "montanas nevadas": "Snow-Covered Mountain",
    "bosques nevados": "Snow-Covered Forest",
}


def basic_aliases(query, exact=False):
    folded = " ".join(
        "".join(
            c for c in unicodedata.normalize("NFD", query.lower()) if not unicodedata.combining(c)
        ).split()
    )
    if len(folded) < 3 or exact and folded not in BASIC_ALIASES:
        return []
    return list(
        dict.fromkeys(name for alias, name in BASIC_ALIASES.items() if alias.startswith(folded))
    )


def name_condition(name, data, query):
    return or_(
        name.icontains(query, autoescape=True),
        and_(basic_condition(data), name.in_(basic_aliases(query))),
    )


def basic_condition(data):
    line = func.coalesce(
        data["card_faces"][0]["type_line"].as_string(), data["type_line"].as_string(), ""
    )
    return and_(line.contains("Basic"), line.contains("Land"))


def is_basic(data):
    line = (data.get("card_faces") or [data])[0].get("type_line", "").partition("—")[0].split()
    return "Basic" in line and "Land" in line


def treatment_condition(data, treatment):
    if treatment == "borderless":
        return data["border_color"].as_string() == "borderless"
    if treatment == "full_art":
        return data["full_art"].as_boolean().is_(True)
    if treatment == "retro":
        return data["frame"].as_string().in_(["1993", "1997"])
    if treatment == "serialized":
        return func.instr(func.json_extract(data, "$.promo_types"), '"serialized"') > 0
    return func.instr(func.json_extract(data, "$.frame_effects"), '"' + treatment + '"') > 0


def creature_condition(data, filters):
    def face_condition(get):
        conditions = [get("type_line").contains("Creature")]
        for key in ("power", "toughness"):
            lo, hi = getattr(filters, key + "_min"), getattr(filters, key + "_max")
            if lo is not None or hi is not None:
                value = get(key)
                # Never cast variable Oracle values such as '*', '1+*' or '?' to zero.
                conditions.append(value.regexp_match(r"^[+-]?[0-9]+(?:\.[0-9]+)?$"))
                if lo is not None:
                    conditions.append(cast(value, Float) >= lo)
                if hi is not None:
                    conditions.append(cast(value, Float) <= hi)
        return and_(*conditions)

    face = func.json_each(data, "$.card_faces").table_valued("value").alias("creature_faces")
    return or_(
        face_condition(lambda key: func.json_extract(data, "$." + key)),
        exists(
            select(1)
            .select_from(face)
            .where(face_condition(lambda key: func.json_extract(face.c.value, "$." + key)))
        ),
    )


def has_creature_filter(filters):
    return any(
        getattr(filters, key + suffix) is not None
        for key in ("power", "toughness")
        for suffix in ("_min", "_max")
    )
