import type { DeckCard, EntryInput, Zone } from "./types";

export function commanderCanAdd(
  card: DeckCard,
  entries: EntryInput[],
  zone: Zone,
) {
  if (zone === "maybe" || card.is_basic || card.copy_limit_unknown) return true;
  const limit = card.copy_limit === undefined ? 1 : card.copy_limit;
  if (limit === null) return true;
  const included = entries
    .filter((e) => e.card_id === card.card_id && e.zone !== "maybe")
    .reduce((sum, e) => sum + e.quantity, 0);
  return included < limit;
}
