"""Synthetic metadata for guided Commander browser tests; never personal inventory."""

from pathlib import Path

from backend.database import DATA, Session
from backend.services.scryfall import store

expected = Path(__file__).resolve().parents[2] / "data" / "e2e"
if DATA != expected:
    raise RuntimeError("This fixture is restricted to data/e2e.")

with Session() as db:
    for key, name, colors, line, legal in [
        ("leader", "E2E Azure Sage", ["U", "R"], "Legendary Creature — Human Wizard", "legal"),
        ("green", "E2E Emerald Scout", ["G"], "Creature — Elf", "legal"),
        ("red", "E2E Spark", ["R"], "Instant", "legal"),
        ("artifact", "E2E Anvil", [], "Artifact", "legal"),
        ("banned", "E2E Forbidden", ["U"], "Sorcery", "banned"),
        ("basic", "E2E Basic Island", ["U"], "Basic Snow Land — Island", "legal"),
        ("nonbasic", "E2E No Stock Land", ["U"], "Land — Island", "legal"),
    ]:
        store(
            db,
            {
                "id": "e2e-guided-print-" + key,
                "oracle_id": "e2e-guided-" + key,
                "name": name,
                "cmc": 2,
                "power": "2" if key == "leader" else None,
                "toughness": "3" if key == "leader" else None,
                "frame_effects": ["showcase"] if key == "leader" else [],
                "type_line": line,
                "oracle_text": "",
                "colors": colors,
                "color_identity": colors,
                "set": "e2e",
                "collector_number": key,
                "set_name": "Synthetic browser fixture",
                "rarity": "rare",
                "prices": {},
                "legalities": {"commander": legal},
                "finishes": ["nonfoil"],
                "lang": "en",
            },
        )
    db.commit()
