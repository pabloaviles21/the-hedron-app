import type { DeckDetail, PhysicalOption } from "./types";

export function allocationPlan(deck: DeckDetail, options: PhysicalOption[]) {
  const values: Record<string, number> = {};
  const remaining = new Map(options.map((o) => [o.item_id, o.free_for_deck]));
  const entries = deck.entries.filter((e) => e.zone !== "maybe");
  const needed = new Map(entries.map((e) => [e.id, e.quantity]));
  // Retain existing choices first, sharing each physical item across all zones.
  for (const allocation of deck.allocations) {
    const entry = entries.find((e) => e.id === allocation.entry_id);
    const option = options.find((o) => o.item_id === allocation.item_id);
    if (!entry || option?.card_id !== entry.card_id) continue;
    const quantity = Math.min(
      allocation.quantity,
      remaining.get(option.item_id) || 0,
      needed.get(entry.id) || 0,
    );
    if (!quantity) continue;
    values[entry.id + "|" + option.item_id] = quantity;
    remaining.set(option.item_id, remaining.get(option.item_id)! - quantity);
    needed.set(entry.id, needed.get(entry.id)! - quantity);
  }
  for (const entry of entries) {
    if (entry.is_basic) continue;
    const choices = options
      .filter((o) => o.card_id === entry.card_id)
      .sort(
        (a, b) =>
          Number(b.printing_id === entry.printing_id) -
          Number(a.printing_id === entry.printing_id),
      );
    for (const option of choices) {
      const quantity = Math.min(
        needed.get(entry.id) || 0,
        remaining.get(option.item_id) || 0,
      );
      if (!quantity) continue;
      const key = entry.id + "|" + option.item_id;
      values[key] = (values[key] || 0) + quantity;
      remaining.set(option.item_id, remaining.get(option.item_id)! - quantity);
      needed.set(entry.id, needed.get(entry.id)! - quantity);
    }
  }
  return values;
}
