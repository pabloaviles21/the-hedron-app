import { expect, it } from "vitest";
import { swapCards } from "./swapCards";
import type { DeckDraft, EntryInput } from "./types";

const entry = (
  card_id: string,
  zone: EntryInput["zone"],
  quantity = 1,
  replacement_card_id: string | null = null,
): EntryInput => ({
  card_id,
  zone,
  quantity,
  replacement_card_id,
  printing_id: card_id + "-print",
  category: card_id,
});
const draft = (entries: EntryInput[]) =>
  ({
    entries,
    name: "Swaps",
    format: "custom",
    status: "draft",
    description: "",
    cover_id: null,
    settings: {},
  }) as DeckDraft;
const canonical = (d: DeckDraft) =>
  [...d.entries].sort((a, b) =>
    (a.card_id + a.zone).localeCompare(b.card_id + b.zone),
  );

it("swaps both cards and reverses their relationship without mutating the source", () => {
  const original = draft([
    entry("out", "main"),
    entry("in", "maybe", 1, "out"),
  ]);
  const result = swapCards(original, "in")!;
  expect(result.entries).toContainEqual(entry("in", "main"));
  expect(result.entries).toContainEqual(entry("out", "maybe", 1, "in"));
  expect(original.entries[0]).toEqual(entry("out", "main"));
  expect(canonical(swapCards(result, "out")!)).toEqual(canonical(original));
});

it("exchanges equal selected quantities, merging destination piles and keeping residual proposals", () => {
  const original = draft([
    entry("out", "main", 4),
    entry("in", "maybe", 3, "out"),
    entry("in", "main", 2),
    entry("out", "maybe", 2, "third"),
    entry("third", "side"),
  ]);
  const result = swapCards(original, "in", 2)!;
  expect(
    result.entries.find((e) => e.card_id === "in" && e.zone === "main")
      ?.quantity,
  ).toBe(4);
  expect(result.entries).toContainEqual(entry("out", "main", 2));
  expect(result.entries).toContainEqual(entry("in", "maybe", 1, "out"));
  expect(result.entries).toContainEqual(entry("out", "maybe", 4, "in"));
  expect(
    result.entries
      .filter((e) => e.zone !== "maybe")
      .reduce((q, e) => q + e.quantity, 0),
  ).toBe(7);
});

it("uses the outgoing zone and rejects obsolete references and limits", () => {
  expect(
    swapCards(
      draft([entry("out", "side"), entry("in", "maybe", 1, "out")]),
      "in",
    )?.entries,
  ).toContainEqual(entry("in", "side"));
  expect(
    swapCards(
      draft([entry("out", "commander"), entry("in", "maybe", 1, "out")]),
      "in",
    )?.entries,
  ).toContainEqual(entry("in", "commander"));
  for (const quantity of [0, 2, 1.5])
    expect(
      swapCards(
        draft([entry("out", "main"), entry("in", "maybe", 1, "out")]),
        "in",
        quantity,
      ),
    ).toBeNull();
  expect(swapCards(draft([entry("in", "maybe", 1, "gone")]), "in")).toBeNull();
  expect(
    swapCards(
      draft([
        entry("out", "main"),
        entry("in", "main", 1000),
        entry("in", "maybe", 1, "out"),
      ]),
      "in",
    ),
  ).toBeNull();
});
