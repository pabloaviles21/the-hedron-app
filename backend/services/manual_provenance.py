"""Recover outstanding manual quantities from the pre-existing confirmation log."""

from datetime import datetime


def recover_manual_quantities(items, events):
    by_id = {item["id"]: item for item in items}
    pending = {}
    for event in sorted(
        events, key=lambda e: (datetime.fromisoformat(e["created_at"]).timestamp(), e["id"])
    ):
        if event["mode"] == "manual":
            item_id = event["data"].get("result", {}).get("item_id")
            quantity = event["data"].get("addition", {}).get("quantity", 0)
            if item_id in by_id and isinstance(quantity, int) and quantity > 0:
                pending[item_id] = pending.get(item_id, 0) + quantity
        elif event["mode"] == "removal":
            for change in event["data"].get("result", {}).get("items", []):
                key = change["item_id"]
                if key in pending:
                    pending[key] = max(0, pending[key] - change.get("manual_removed", 0))
        elif event["mode"] == "full":
            pending.clear()
        elif event["mode"] == "partial":
            folders = event["data"].get("summary", {}).get("folders", [])
            pending = {
                key: value for key, value in pending.items() if by_id[key]["folder"] not in folders
            }
    return {key: min(value, max(0, by_id[key]["quantity"])) for key, value in pending.items()}
