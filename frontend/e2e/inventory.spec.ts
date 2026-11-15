import { test, expect } from "@playwright/test";

test("añadir copias físicas desde colección eligiendo impresión y atributos", async ({
  page,
  request,
}) => {
  const before = (await (await request.get("/api/stats")).json()).copies;
  await page.route("**/api/inventory/catalog?**", async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("online")).toBe("true");
    url.searchParams.set("online", "false");
    const response = await request.get(url.toString());
    await route.fulfill({ json: await response.json() });
  });
  await page.goto("/collection");
  await page
    .getByRole("button", { name: "Añadir cartas", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Añadir cartas a mi colección",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("checkbox", { name: "Buscar también en Scryfall" }),
  ).toHaveCount(0);
  expect(
    await dialog.evaluate((node) => {
      const r = node.getBoundingClientRect();
      return (
        Math.abs(r.x + r.width / 2 - innerWidth / 2) < 2 &&
        Math.abs(r.y + r.height / 2 - innerHeight / 2) < 2
      );
    }),
  ).toBe(true);
  await dialog
    .getByRole("textbox", { name: "Nombre de la carta", exact: true })
    .fill("Sol Ring");
  await dialog
    .getByRole("button", { name: "Elegir Sol Ring cmm 410 en", exact: true })
    .click();
  await dialog
    .getByRole("spinbutton", { name: "Cantidad", exact: true })
    .fill("2");
  await dialog
    .getByRole("combobox", { name: "Idioma", exact: true })
    .selectOption("es");
  await dialog
    .getByRole("combobox", { name: "Carpeta", exact: true })
    .selectOption("Pruebas E2E");
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: "test-results/inventory-addition.png",
    fullPage: true,
  });
  await dialog
    .getByRole("button", { name: "Añadir a mi colección", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("2 copias añadidas");
  expect((await (await request.get("/api/stats")).json()).copies).toBe(
    before + 2,
  );
  const found = (
    await (
      await request.get("/api/collection?folder=Pruebas%20E2E&language=es")
    ).json()
  ).items;
  expect(found[0].matched).toBe(2);
  // Restore only the isolated Playwright inventory, using already cached prints.
  const csv =
    "Name,Quantity,Set code,Collector number,Foil,Language,Condition,Binder Name,Binder Type\nSol Ring,3,cmm,410,normal,en,near_mint,Pruebas E2E,collection\nSol Ring,1,c21,263,normal,en,near_mint,Pruebas E2E,collection";
  await page.goto("/import");
  await page.locator("input[type=file]").setInputFiles({
    name: "preserve-manual.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page
    .getByRole("button", { name: "Previsualizar importación", exact: true })
    .click();
  await expect(
    page.getByText(/Se conservarán 2 copias de altas manuales/),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/manual-preservation-preview.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Confirmar importación", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Colección actualizada", exact: true }),
  ).toBeVisible();
  expect((await (await request.get("/api/stats")).json()).copies).toBe(
    before + 2,
  );
  // Absorb test additions into a CSV, then remove them from the isolated fixture.
  for (const content of [
    csv + "\nSol Ring,2,cmm,410,normal,es,near_mint,Pruebas E2E,collection",
    csv,
  ]) {
    const preview = await (
      await request.post("/api/imports/preview", {
        multipart: {
          file: {
            name: "fixture.csv",
            mimeType: "text/csv",
            buffer: Buffer.from(content),
          },
          mode: "full",
          cache_only: "true",
        },
      })
    ).json();
    expect(preview.can_confirm).toBe(true);
    expect(
      (
        await request.post("/api/imports/confirm", { data: { id: preview.id } })
      ).ok(),
    ).toBe(true);
  }
});
