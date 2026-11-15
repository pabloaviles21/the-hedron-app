import { expect, it } from "vitest";
import { commanderCanAdd } from "./catalogRules";
import type { DeckCard, EntryInput } from "./types";

it("hides a newly selected singleton from the unsaved draft and restores it after undo", () => {
  const card = { card_id: "card", copy_limit: 1 } as DeckCard;
  const entry = { card_id: "card", zone: "main", quantity: 1 } as EntryInput;
  expect(commanderCanAdd(card, [], "main")).toBe(true);
  expect(commanderCanAdd(card, [entry], "main")).toBe(false);
  expect(commanderCanAdd(card, [{ ...entry, zone: "commander" }], "main")).toBe(
    false,
  );
  expect(commanderCanAdd(card, [{ ...entry, zone: "maybe" }], "main")).toBe(
    true,
  );
  expect(commanderCanAdd(card, [], "main")).toBe(true);
});

it("keeps basics and explicit extra-copy allowances until their actual limit", () => {
  const card = { card_id: "card", copy_limit: 1 } as DeckCard;
  const entry = { card_id: "card", zone: "main", quantity: 8 } as EntryInput;
  expect(commanderCanAdd({ ...card, is_basic: true }, [entry], "main")).toBe(
    true,
  );
  expect(commanderCanAdd({ ...card, copy_limit: null }, [entry], "main")).toBe(
    true,
  );
  expect(commanderCanAdd({ ...card, copy_limit: 9 }, [entry], "main")).toBe(
    true,
  );
  expect(
    commanderCanAdd(
      { ...card, copy_limit: 9 },
      [{ ...entry, quantity: 9 }],
      "main",
    ),
  ).toBe(false);
});
