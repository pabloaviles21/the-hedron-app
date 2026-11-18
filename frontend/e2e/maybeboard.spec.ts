import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

test("maybeboard recuerda la carta a sustituir y deshacer recupera la propuesta", async ({
  page,
  request,
}) => {
  execFileSync(
    path.resolve("../.venv/Scripts/python.exe"),
    ["-m", "backend.tests.seed_deck_e2e"],
    {
      cwd: path.resolve(".."),
      env: { ...process.env, MTG_DATA_DIR: "data/e2e" },
    },
  );
  let d = await (
    await request.post("/api/decks", {
      data: { name: "E2E Cambios maybeboard", format: "custom" },
    })
  ).json();
  d = await (
    await request.put("/api/decks/" + d.id, {
      data: {
        ...d,
        entries: [
          { card_id: "e2e-guided-leader", zone: "main", quantity: 1 },
          { card_id: "e2e-guided-artifact", zone: "maybe", quantity: 1 },
          { card_id: "e2e-guided-red", zone: "maybe", quantity: 1 },
        ],
      },
    })
  ).json();
  await page.goto("/decks/" + d.id);
  await page.getByRole("button", { name: /^Maybeboard/ }).click();
  const choice = page.getByRole("combobox", {
    name: "Sustituir con E2E Anvil",
    exact: true,
  });
  await choice.selectOption("e2e-guided-leader");
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/decks/" + d.id)).json()).entries.find(
          (e: { card_id: string }) => e.card_id === "e2e-guided-artifact",
        ).replacement_card_id,
    )
    .toBe("e2e-guided-leader");
  await page.reload();
  await page.getByRole("button", { name: /^Maybeboard/ }).click();
  await expect(choice).toHaveValue("e2e-guided-leader");
  await page.screenshot({ path: "test-results/maybeboard-replacements.png" });
  await page.getByRole("button", { name: /^Mazo principal/ }).click();
  await page
    .getByRole("button", { name: "Retirar E2E Azure Sage", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/decks/" + d.id)).json()).entries.find(
          (e: { card_id: string }) => e.card_id === "e2e-guided-artifact",
        ).replacement_card_id,
    )
    .toBeNull();
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await page.getByRole("button", { name: /^Maybeboard/ }).click();
  await expect(choice).toHaveValue("e2e-guided-leader");
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/decks/" + d.id)).json()).entries.find(
          (e: { card_id: string }) => e.card_id === "e2e-guided-artifact",
        ).replacement_card_id,
    )
    .toBe("e2e-guided-leader");
  d = await (await request.get("/api/decks/" + d.id)).json();
  await request.delete(`/api/decks/${d.id}?revision=${d.revision}`);
});
