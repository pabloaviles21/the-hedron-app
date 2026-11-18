import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

test.beforeEach(async ({ page, request }) => {
  await page.route("**/api/inventory/catalog?**", async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("online")).toBe("true");
    url.searchParams.set("online", "false");
    const response = await request.get(url.toString());
    await route.fulfill({ json: await response.json() });
  });
});

const money = (value: number | null) =>
  value === null
    ? "Sin precio"
    : new Intl.NumberFormat("es-ES", {
        style: "currency",
        currency: "EUR",
      }).format(value);
function seed() {
  execFileSync(
    path.resolve("../.venv/Scripts/python.exe"),
    ["-m", "backend.tests.seed_deck_e2e"],
    {
      cwd: path.resolve(".."),
      env: { ...process.env, MTG_DATA_DIR: "data/e2e" },
    },
  );
}

test("Wants independiente: crear, precios, cantidades, desconocidos, duplicar y eliminar", async ({
  page,
  request,
}) => {
  seed();
  const before = (await (await request.get("/api/stats")).json()).copies;
  await page.goto("/wants");
  await expect(
    page.getByRole("heading", { name: "Wants.", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nueva lista", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Nombre de la lista", exact: true })
    .fill("E2E Wants Compra");
  await dialog
    .getByRole("button", { name: "Crear lista", exact: true })
    .click();
  await expect(page).toHaveURL(/\/wants\/[a-z0-9-]+$/);
  const id = page.url().split("/").pop()!;
  await page
    .getByRole("button", { name: "Añadir cartas", exact: true })
    .first()
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("checkbox", { name: "Buscar también en Scryfall" }),
  ).toHaveCount(0);
  await dialog
    .getByRole("textbox", { name: "Buscar carta", exact: true })
    .fill("Sol Ring");
  await expect(
    dialog.getByRole("button", {
      name: "Ver impresiones de Sol Ring",
      exact: true,
    }),
  ).toHaveCount(1);
  await dialog
    .getByRole("button", { name: "Ver impresiones de Sol Ring", exact: true })
    .click();
  await expect(dialog.getByText(/No foil:/).first()).toBeVisible();
  await page.screenshot({ path: "test-results/wants-printing-picker.png" });
  await dialog
    .getByRole("button", { name: "Elegir Sol Ring cmm 410 en", exact: true })
    .click();
  await dialog
    .getByRole("spinbutton", { name: "Cantidad deseada", exact: true })
    .fill("2");
  await dialog
    .getByRole("button", { name: "Añadir a Wants", exact: true })
    .click();
  await expect(page.locator(".want-entry")).toHaveCount(1);
  let value = await (await request.get("/api/wants/" + id)).json();
  expect(value.items[0].unit_price).not.toBeNull();
  await expect(page.locator(".want-summary strong")).toHaveText(
    money(value.items[0].unit_price * 2),
  );
  await page
    .getByRole("button", { name: "Aumentar Sol Ring", exact: true })
    .click();
  await expect(page.locator(".want-summary strong")).toHaveText(
    money(value.items[0].unit_price * 3),
  );
  await page
    .getByRole("button", { name: "Añadir cartas", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Buscar carta", exact: true })
    .fill("E2E Spark");
  await dialog
    .getByRole("button", { name: "Ver impresiones de E2E Spark", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Elegir E2E Spark e2e red en", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Añadir a Wants", exact: true })
    .click();
  await expect(page.locator(".want-entry")).toHaveCount(2);
  await expect(
    page.getByText("Subtotal conocido", { exact: true }),
  ).toBeVisible();
  value = await (await request.get("/api/wants/" + id)).json();
  expect(value.unknown_copies).toBe(1);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: "test-results/wants-manual.png",
    fullPage: true,
  });
  expect((await (await request.get("/api/stats")).json()).copies).toBe(before);
  await page
    .getByRole("button", { name: "Editar nombre", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Nombre de la lista", exact: true })
    .fill("E2E Wants Renombrada");
  await dialog
    .getByRole("button", { name: "Guardar lista", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "E2E Wants Renombrada", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Duplicar lista", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "E2E Wants Renombrada · copia",
      exact: true,
    }),
  ).toBeVisible();
  const copyId = page.url().split("/").pop()!;
  expect(copyId).not.toBe(id);
  await page
    .getByRole("button", { name: "Eliminar lista", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Eliminar lista", exact: true })
    .click();
  await expect(page).toHaveURL(/\/wants$/);
  value = await (await request.get("/api/wants/" + id)).json();
  await request.delete(`/api/wants/${id}?revision=${value.revision}`);
});

test("Wants importa un archivo de texto con revisión y exporta sus impresiones", async ({
  page,
  request,
}) => {
  const w = await (
    await request.post("/api/wants", { data: { name: "E2E Wants Texto" } })
  ).json();
  const stock = (await (await request.get("/api/stats")).json()).copies;
  await page.goto("/wants/" + w.id);
  await page
    .getByRole("button", { name: "Importar texto", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Lista de cartas", exact: true })
    .fill("0 Sol Ring");
  await dialog
    .getByRole("button", { name: "Revisar importación", exact: true })
    .click();
  await expect(dialog.getByText(/Cantidad fuera/)).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Importar a la lista", exact: true }),
  ).toBeDisabled();
  const text = "2 Sol Ring (CMM) 410 [foil]\n1 Sol Ring (C21) 263 [nonfoil]";
  await dialog.locator("input[type=file]").setInputFiles({
    name: "wants.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  await dialog
    .getByRole("button", { name: "Revisar importación", exact: true })
    .click();
  await expect(
    dialog.getByText("3 copias reconocidas", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/wants-text-import.png" });
  await dialog
    .getByRole("button", { name: "Importar a la lista", exact: true })
    .click();
  await expect(page.locator(".want-entry")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Exportar texto", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("textbox", { name: "Texto de la lista", exact: true }),
  ).toContainText("2 Sol Ring (CMM) 410 [foil]");
  const download = page.waitForEvent("download");
  await dialog
    .getByRole("button", { name: "Descargar .txt", exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("E2E Wants Texto.txt");
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString("utf8")).toContain(
    "1 Sol Ring (C21) 263 [nonfoil]",
  );
  expect((await (await request.get("/api/stats")).json()).copies).toBe(stock);
  const fresh = await (await request.get("/api/wants/" + w.id)).json();
  await request.delete(`/api/wants/${w.id}?revision=${fresh.revision}`);
});

test("Wants automático sigue faltantes, se vacía al adquirir y se adapta a móvil", async ({
  page,
  request,
}) => {
  seed();
  const collection = (
    await (await request.get("/api/collection?q=Sol%20Ring")).json()
  ).items[0];
  let deck = await (
    await request.post("/api/decks", {
      data: { name: "E2E Wants Auto", format: "custom" },
    })
  ).json();
  deck = await (
    await request.put("/api/decks/" + deck.id, {
      data: {
        name: deck.name,
        format: "custom",
        revision: deck.revision,
        entries: [
          { card_id: collection.id, quantity: 6, zone: "main" },
          { card_id: "e2e-guided-basic", quantity: 40, zone: "main" },
          { card_id: "e2e-guided-red", quantity: 1, zone: "maybe" },
        ],
      },
    })
  ).json();
  const id = deck.want_list_id;
  expect(id).toBeTruthy();
  await page.goto("/decks/" + deck.id);
  await page
    .getByRole("link", { name: "Ver Wants del mazo", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp("/wants/" + id + "$"));
  await expect(
    page.getByRole("heading", {
      name: "Faltantes · E2E Wants Auto",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".want-entry")).toHaveCount(1);
  await expect(page.locator(".want-quantity")).toHaveText("×2");
  await expect(
    page.getByRole("button", { name: "Añadir cartas", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Añadir cartas", exact: true })
    .click();
  const picker = page.getByRole("dialog");
  await picker
    .getByRole("textbox", { name: "Buscar carta", exact: true })
    .fill("E2E Spark");
  await picker
    .getByRole("button", { name: "Ver impresiones de E2E Spark", exact: true })
    .click();
  await picker
    .getByRole("button", { name: "Elegir E2E Spark e2e red en", exact: true })
    .click();
  await picker
    .getByRole("button", { name: "Añadir a Wants", exact: true })
    .click();
  await expect(
    page.getByText("Añadida manualmente", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".want-entry")).toHaveCount(2);
  await page.screenshot({
    path: "test-results/wants-automatic.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/wants-mobile.png",
    fullPage: true,
  });
  // An existing stock CSV gains two copies: the linked shopping list must clear.
  const csv =
    "Name,Quantity,Set code,Collector number,Foil,Language,Condition,Binder Name,Binder Type\nSol Ring,5,cmm,410,normal,en,near_mint,Pruebas E2E,collection\nSol Ring,1,c21,263,normal,en,near_mint,Pruebas E2E,collection";
  async function importFixture(content: string) {
    const p = await (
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
    expect(
      (await request.post("/api/imports/confirm", { data: { id: p.id } })).ok(),
    ).toBe(true);
  }
  await importFixture(csv);
  await page.reload();
  await expect(page.locator(".want-entry")).toHaveCount(1);
  await expect(
    page.getByText("Añadida manualmente", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Aumentar E2E Spark", exact: true })
    .click();
  await expect(
    page.getByRole("spinbutton", { name: /^Cantidad de E2E Spark/ }),
  ).toHaveValue("2");
  await page
    .getByRole("button", { name: "Retirar E2E Spark", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "No quedan cartas por comprar",
      exact: true,
    }),
  ).toBeVisible();
  expect((await (await request.get("/api/wants/" + id)).json()).copies).toBe(0);
  await page.goto("/wants");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await request.delete(`/api/decks/${deck.id}?revision=${deck.revision}`);
  expect((await request.get("/api/wants/" + id)).status()).toBe(404);
  await importFixture(csv.replace("Sol Ring,5,cmm", "Sol Ring,3,cmm"));
});
