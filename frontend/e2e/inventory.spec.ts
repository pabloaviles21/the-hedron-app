import { test, expect } from "@playwright/test";

test("importación concilia un alta manual con otro idioma sin duplicar", async ({
  page,
  request,
}) => {
  const cards = await (
    await request.get("/api/collection?q=Sol%20Ring")
  ).json();
  const detail = await (
    await request.get("/api/cards/" + cards.items[0].id)
  ).json();
  const printing = detail.copies[0].printing_id;
  const folder = "Conciliación E2E";
  const before = (await (await request.get("/api/stats")).json()).copies;
  const manual = await request.post("/api/inventory/additions", {
    data: {
      id: crypto.randomUUID(),
      printing_id: printing,
      quantity: 1,
      language: "en",
      condition: "near_mint",
      finish: "nonfoil",
      folder,
    },
  });
  expect(manual.ok()).toBeTruthy();
  await page.goto("/import");
  await page.getByRole("radio", { name: "Solo determinadas carpetas" }).check();
  const csv = `Name,Quantity,Scryfall ID,Foil,Language,Condition,Binder Name,Binder Type\nSol Ring,1,${printing},normal,es,near_mint,${folder},collection`;
  await page.locator("input[type=file]").setInputFiles({
    name: "reconcile.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Previsualizar importación" }).click();
  const choice = page.getByRole("combobox", { name: /^Conciliar Sol Ring/ });
  await expect(choice).toBeVisible();
  const confirm = page.getByRole("button", { name: "Confirmar importación" });
  await expect(confirm).toBeDisabled();
  await choice.selectOption("included");
  await expect(confirm).toBeEnabled();
  await page.screenshot({
    path: "test-results/import-reconciliation.png",
    fullPage: true,
  });
  await confirm.click();
  await expect(
    page.getByRole("heading", { name: "Colección actualizada", exact: true }),
  ).toBeVisible();
  expect((await (await request.get("/api/stats")).json()).copies).toBe(
    before + 1,
  );
  const empty = await (
    await request.post("/api/imports/preview", {
      multipart: {
        file: {
          name: "empty.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(csv.split("\n")[0]),
        },
        mode: "partial",
        folders: JSON.stringify([folder]),
        cache_only: "true",
      },
    })
  ).json();
  expect(
    (
      await request.post("/api/imports/confirm", {
        data: { id: empty.id, allow_empty_scope: true },
      })
    ).ok(),
  ).toBe(true);
  expect((await (await request.get("/api/stats")).json()).copies).toBe(before);
});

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
  for (const choice of await page
    .getByRole("combobox", { name: /^Conciliar/ })
    .all()) {
    await choice.selectOption("keep");
  }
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
