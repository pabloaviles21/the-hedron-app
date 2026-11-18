import type { DeckDraft, EntryInput } from "./types";

export function replacementTarget(draft: DeckDraft, incoming: EntryInput) {
  return (["main", "side", "commander"] as const)
    .map((zone) =>
      draft.entries.find(
        (e) => e.zone === zone && e.card_id === incoming.replacement_card_id,
      ),
    )
    .find((entry) => !!entry);
}

/** Exchange equal quantities, keeping the reverse proposal on the outgoing card. */
export function swapCards(
  draft: DeckDraft,
  cardId: string,
  quantity = 1,
): DeckDraft | null {
  const incoming = draft.entries.find(
    (e) => e.zone === "maybe" && e.card_id === cardId,
  );
  if (!incoming || incoming.card_id === incoming.replacement_card_id)
    return null;
  const outgoing = replacementTarget(draft, incoming);
  if (
    !outgoing ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > Math.min(incoming.quantity, outgoing.quantity)
  )
    return null;
  const entries = draft.entries
    .map((entry) =>
      entry === incoming || entry === outgoing
        ? { ...entry, quantity: entry.quantity - quantity }
        : { ...entry },
    )
    .filter((entry) => entry.quantity > 0);
  function insert(
    source: EntryInput,
    zone: EntryInput["zone"],
    replacement: string | null,
  ) {
    const existing = entries.find(
      (entry) => entry.card_id === source.card_id && entry.zone === zone,
    );
    if (existing) {
      if (existing.quantity + quantity > 1000) return false;
      existing.quantity += quantity;
      existing.replacement_card_id = replacement;
    } else {
      entries.push({
        ...source,
        zone,
        quantity,
        replacement_card_id: replacement,
      });
    }
    return true;
  }
  if (
    !insert(incoming, outgoing.zone, null) ||
    !insert(outgoing, "maybe", incoming.card_id)
  )
    return null;
  return { ...draft, entries };
}
