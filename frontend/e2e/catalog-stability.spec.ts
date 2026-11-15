import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

test("five Commander additions preserve the catalog and scroll through a fetch failure", async ({
  page,
  request,
}) => {
  execFileSync(
    path.resolve("../.venv/Scripts/python.exe"),
    ["-m", "backend.tests.seed_deck_e2e", "--scroll"],
    {
      cwd: path.resolve(".."),
      env: { ...process.env, MTG_DATA_DIR: "data/e2e" },
    },
  );
  let deck = await (
    await request.post("/api/decks", {
      data: { name: "E2E Hedron Scroll", format: "commander" },
    })
  ).json();
  deck = await (
    await request.put(`/api/decks/${deck.id}`, {
      data: {
        ...deck,
        revision: deck.revision,
        entries: [
          { card_id: "e2e-guided-leader", quantity: 1, zone: "commander" },
        ],
      },
    })
  ).json();
  let fail = false;
  await page.route("**/api/decks/*/catalog?**", async (route) => {
    if (fail) await route.abort();
    else await route.continue();
  });
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(`/decks/${deck.id}`);
  await page
    .getByRole("button", { name: "Editor vertical", exact: true })
    .click();
  await page.getByLabel("Fuente de cartas").selectOption("catalog");
  const response = page.waitForResponse(
    (r) =>
      r.url().includes("/catalog?") &&
      new URL(r.url()).searchParams.get("q") === "Zzz Catalog",
  );
  await page.getByLabel("Buscar cartas para el mazo").fill("Zzz Catalog");
  await response;
  const pane = page.locator(".deck-catalog-results");
  await expect(pane).toHaveAttribute("aria-busy", "false");
  const originalGrid = await page.locator(".deck-catalog-grid").elementHandle();
  for (let i = 0; i < 5; i++) {
    fail = i === 3;
    await pane.evaluate((node) => {
      node.scrollTop = 650;
    });
    const label = await pane.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const visible = Array.from(node.querySelectorAll(".catalog-add")).filter(
        (button) => {
          const r = button.getBoundingClientRect();
          return r.top > box.top + 10 && r.bottom < box.bottom - 10;
        },
      );
      return (
        visible[1]?.getAttribute("aria-label") ||
        visible[0]?.getAttribute("aria-label")
      );
    });
    expect(label).toBeTruthy();
    await page.getByRole("button", { name: label!, exact: true }).click();
    await expect
      .poll(
        async () =>
          (await (await request.get(`/api/decks/${deck.id}`)).json())
            .main_count,
      )
      .toBe(i + 1);
    if (fail)
      await expect(
        page.getByText(/No se pudo renovar el catálogo/),
      ).toBeVisible();
    else await expect(pane).toHaveAttribute("aria-busy", "false");
    expect(await originalGrid!.evaluate((node) => node.isConnected)).toBe(true);
    expect(await pane.evaluate((node) => node.scrollTop)).toBeGreaterThan(150);
    await expect(
      page.getByRole("heading", { name: "No se pudo abrir el mazo" }),
    ).toHaveCount(0);
  }
  await page.screenshot({
    path: "test-results/catalog-stable-after-five-additions.png",
  });
  const saved = await (await request.get(`/api/decks/${deck.id}`)).json();
  expect(saved.main_count).toBe(5);
  await request.delete(`/api/decks/${deck.id}?revision=${saved.revision}`);
});
