import { test, expect } from "@playwright/test";

test("shutdown replaces sidebar details and confirms closure without stopping the test server", async ({
  page,
}) => {
  let stopped = false;
  let busy = true;
  await page.route("**/api/runtime/status", (route) =>
    route.fulfill({
      json: {
        can_shutdown: true,
        stopping: false,
        shutdown_token: "isolated-fixture",
      },
    }),
  );
  await page.route("**/api/runtime/shutdown", async (route) => {
    if (busy) {
      await route.fulfill({
        status: 409,
        json: {
          detail:
            "Hay una operación en curso. Espera a que termine y vuelve a apagar.",
        },
      });
      return;
    }
    expect(route.request().postDataJSON()).toEqual({
      token: "isolated-fixture",
    });
    stopped = true;
    await route.fulfill({ status: 202, json: { status: "stopping" } });
  });
  await page.route("**/api/health", async (route) => {
    if (stopped) await route.abort();
    else await route.continue();
  });
  await page.goto("/");
  const button = page.getByRole("button", {
    name: "Apagar The Hedron",
    exact: true,
  });
  await expect(button).toBeEnabled();
  await expect(page.locator(".sidebar-footer")).not.toContainText(
    "Tu colección, en local",
  );
  await expect(page.locator(".sidebar-footer")).not.toContainText("Scryfall");
  await page.screenshot({
    path: "test-results/shutdown-sidebar.png",
    fullPage: true,
  });
  await button.click();
  const dialog = page.getByRole("dialog", {
    name: "Apagar The Hedron",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(stopped).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button).toBeVisible();
  await button.click();
  await dialog.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Hay una operación en curso",
  );
  expect(stopped).toBe(false);
  busy = false;
  await dialog.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The Hedron está apagado", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/abre el acceso directo del escritorio/),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/shutdown-confirmed-mobile.png" });
});
