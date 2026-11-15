import { expect, it } from "vitest";
import { allocationPlan } from "./allocationPlan";
import type {
  Allocation,
  DeckDetail,
  DeckEntry,
  PhysicalOption,
} from "./types";

const entry = (id: string, quantity: number, extra = {}) =>
  ({
    id,
    card_id: "card",
    quantity,
    zone: "main",
    printing_id: "preferred",
    ...extra,
  }) as DeckEntry;
const option = (item_id: number, free_for_deck: number, extra = {}) =>
  ({
    item_id,
    card_id: "card",
    free_for_deck,
    printing_id: "other",
    ...extra,
  }) as PhysicalOption;
const deck = (entries: DeckEntry[], allocations: Partial<Allocation>[] = []) =>
  ({ entries, allocations }) as DeckDetail;

it("preserves existing choices before filling with the preferred printing", () => {
  const result = allocationPlan(
    deck([entry("main", 3)], [{ entry_id: "main", item_id: 1, quantity: 1 }]),
    [option(1, 3), option(2, 2, { printing_id: "preferred" })],
  );
  expect(result).toEqual({ "main|1": 1, "main|2": 2 });
});

it("shares limited stock across zones and respects other decks' reservations", () => {
  const result = allocationPlan(
    deck([entry("main", 2), entry("side", 2, { zone: "side" })]),
    [option(1, 1), option(2, 0), option(3, 2)],
  );
  expect(result).toEqual({ "main|1": 1, "main|3": 1, "side|3": 1 });
});

it("repairs obsolete reservations and ignores maybeboard and unreserved basic lands", () => {
  const result = allocationPlan(
    deck(
      [
        entry("main", 2),
        entry("basic", 30, { is_basic: true }),
        entry("maybe", 2, { zone: "maybe" }),
      ],
      [{ entry_id: "main", item_id: 99, quantity: 2 }],
    ),
    [option(1, 2)],
  );
  expect(result).toEqual({ "main|1": 2 });
});
