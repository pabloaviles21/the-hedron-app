import { test, expect } from "@playwright/test";

test("price refresh keeps navigation usable and its notice fits on mobile", async ({
  page,
}) => {
  let complete = false;
  const status = () => ({
    printings_cached: 150,
    last_update: null,
    busy: !complete,
    running: !complete,
    total: 150,
    processed: complete ? 150 : 75,
    updated: complete ? 150 : 75,
    started_at: "2026-11-15T10:00:00Z",
    finished_at: complete ? "2026-11-15T10:00:10Z" : null,
    last_successful_refresh: complete ? "2026-11-15T10:00:10Z" : null,
    last_refresh_error: null,
    automatic_refresh: true,
  });
  await page.route("**/api/scryfall/status", (route) =>
    route.fulfill({ json: status() }),
  );
  await page.route("**/api/scryfall/refresh/start", (route) =>
    route.fulfill({ json: status() }),
  );
  await page.goto("/");
  await expect(page.getByText(/Renovando precios · 75 \/ 150/)).toBeVisible();
  await page.getByRole("link", { name: "Mi colección", exact: true }).click();
  await expect(page).toHaveURL(/\/collection$/);
  await expect(page.getByText(/Renovando precios · 75 \/ 150/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const closeFilters = page.getByRole("button", { name: "Cerrar filtros" });
  if (await closeFilters.isVisible()) await closeFilters.click();
  await expect(
    page.getByRole("link", { name: "Ver detalles", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/price-refresh-mobile.png" });
  complete = true;
  await expect(page.getByText(/Renovando precios/)).toHaveCount(0);
});
