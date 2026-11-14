import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

test("preferencia de impresión persiste en colección y carrusel, y la ficha muestra sus mazos", async ({
  page,
  request,
}) => {
  const group = (
    await (await request.get("/api/collection?q=Sol%20Ring")).json()
  ).items[0];
  const card = await (await request.get("/api/cards/" + group.id)).json();
  const preferred = card.copies.find(
    (p: { image: string }) => p.image !== group.image,
  );
  const deck = await (
    await request.post("/api/decks", {
      data: { name: "E2E Hedron Card Usage", format: "custom" },
    })
  ).json();
  const save = await (
    await request.put("/api/decks/" + deck.id, {
      data: {
        name: deck.name,
        format: deck.format,
        revision: deck.revision,
        entries: [{ card_id: group.id, zone: "main", quantity: 2 }],
      },
    })
  ).json();
  await request.post(`/api/cards/${group.id}/favorite`, {
    data: { favorite: true },
  });
  await page.goto("/collection");
  await page.getByRole("button", { name: "Ver Sol Ring", exact: true }).click();
  await page.getByRole("tab", { name: "Mis copias", exact: true }).click();
  await page
    .locator(".copy-row")
    .filter({ hasText: preferred.set_name })
    .first()
    .click();
  await page
    .getByRole("button", {
      name: "Usar esta impresión como preferida",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Impresión preferida", exact: true }),
  ).toBeDisabled();
  await page.getByRole("tab", { name: /^Mazos/ }).click();
  await expect(
    page.getByRole("link", { name: deck.name, exact: true }),
  ).toHaveAttribute("href", "/decks/" + deck.id);
  await expect(
    page.getByText("Mazo principal · 2 copias en la lista", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/card-preference-decks.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(page.locator(".collection-card img").first()).toHaveAttribute(
    "src",
    preferred.image,
  );
  await page.reload();
  await expect(page.locator(".collection-card img").first()).toHaveAttribute(
    "src",
    preferred.image,
  );
  await page.goto("/");
  await expect(page.locator(".orbit-card img").first()).toHaveAttribute(
    "src",
    preferred.image,
  );
  await expect(page.getByText("EL SANTUARIO", { exact: true })).toHaveCount(0);
  await request.post(`/api/cards/${group.id}/preferred-printing`, {
    data: { printing_id: null },
  });
  await request.post(`/api/cards/${group.id}/favorite`, {
    data: { favorite: false },
  });
  await request.delete(`/api/decks/${deck.id}?revision=${save.revision}`);
});

test("filtros de criaturas y tratamiento, paginación arriba y básicas sin stock físico", async ({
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
  const addition = await request.post("/api/inventory/additions", {
    data: {
      id: crypto.randomUUID(),
      printing_id: "e2e-guided-print-leader",
      quantity: 1,
      folder: "E2E Features",
    },
  });
  expect(addition.ok()).toBe(true);
  const copies = (await (await request.get("/api/stats")).json()).copies;
  await page.goto("/collection?page_size=1");
  const power = page.getByRole("group", {
    name: "Fuerza (criaturas)",
    exact: true,
  });
  await power.getByRole("spinbutton", { name: "Mín.", exact: true }).fill("2");
  const toughness = page.getByRole("group", {
    name: "Resistencia (criaturas)",
    exact: true,
  });
  await toughness
    .getByRole("spinbutton", { name: "Mín.", exact: true })
    .fill("3");
  await page
    .getByRole("combobox", { name: "Tratamiento", exact: true })
    .selectOption("showcase");
  await expect(
    page.getByRole("button", { name: "Ver E2E Azure Sage", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/treatment=showcase/);
  await page.goto("/collection?page_size=1");
  await page.evaluate(() => {
    document.body.style.minHeight = "2000px";
    window.scrollTo(0, 900);
  });
  await page.getByRole("button", { name: /Siguiente/ }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const deck = await (
    await request.post("/api/decks", {
      data: { name: "E2E Hedron Basics", format: "custom" },
    })
  ).json();
  await page.goto("/decks/" + deck.id);
  await page.getByLabel("Buscar cartas para el mazo").fill("E2E Basic Island");
  await page
    .getByRole("checkbox", { name: "Solo disponibles", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Añadir E2E Basic Island", exact: true })
    .click();
  const quantity = page.getByRole("spinbutton", {
    name: "Cantidad de E2E Basic Island",
    exact: true,
  });
  await quantity.fill("40");
  await quantity.press("Enter");
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/decks/" + deck.id)).json()).main_count,
    )
    .toBe(40);
  await expect(page.locator(".editor-count")).toContainText("Completo");
  expect((await (await request.get("/api/stats")).json()).copies).toBe(copies);
  await page.getByLabel("Buscar cartas para el mazo").fill("E2E No Stock Land");
  await expect(
    page.getByRole("button", { name: "Añadir E2E No Stock Land", exact: true }),
  ).toHaveCount(0);
  const fresh = await (await request.get("/api/decks/" + deck.id)).json();
  expect(fresh.analysis.missing).toBe(0);
  expect(fresh.analysis.basic_missing).toBe(40);
  await page
    .getByRole("button", { name: "Volver a mis mazos", exact: true })
    .click();
  await expect(
    page.locator(".deck-tile").filter({ hasText: deck.name }),
  ).toContainText("Completo · 100%");
  await request.delete(`/api/decks/${deck.id}?revision=${fresh.revision}`);
  const csv =
    "Name,Quantity,Set code,Collector number,Foil,Language,Condition,Binder Name,Binder Type\nSol Ring,3,cmm,410,normal,en,near_mint,Pruebas E2E,collection\nSol Ring,1,c21,263,normal,en,near_mint,Pruebas E2E,collection";
  for (const content of [
    csv +
      "\nE2E Azure Sage,1,e2e,leader,normal,en,near_mint,E2E Features,collection",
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
    expect(
      (
        await request.post("/api/imports/confirm", { data: { id: preview.id } })
      ).ok(),
    ).toBe(true);
  }
});
