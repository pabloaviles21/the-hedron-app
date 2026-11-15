import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

async function expectCentered(dialog: import("@playwright/test").Locator) {
  const centered = await dialog.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return (
      Math.abs(r.x + r.width / 2 - innerWidth / 2) <= 2 &&
      Math.abs(r.y + r.height / 2 - innerHeight / 2) <= 2
    );
  });
  expect(centered).toBe(true);
  expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(681);
}

test("Commander elige primero líder y después cartas legales de su identidad", async ({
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
  const deck = await (
    await request.post("/api/decks", {
      data: { name: "E2E Hedron Guided", format: "commander" },
    })
  ).json();
  await page.setViewportSize({ width: 1860, height: 900 });
  await page.goto("/decks/" + deck.id);
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.getByLabel("Fuente de cartas").selectOption("catalog");
  await expect(
    page.getByRole("button", { name: "Añadir E2E Azure Sage", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Añadir Sol Ring", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Añadir E2E Azure Sage", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Añadir E2E Spark", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Añadir E2E Anvil", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Añadir E2E Emerald Scout", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Añadir E2E Forbidden", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", {
      name: "Identidad del comandante",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "Solo cartas que poseo", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "Legales en el formato", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "No incluidas", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Añadir E2E Spark", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Añadir E2E Spark", exact: true }),
  ).toHaveCount(0, { timeout: 500 });
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/decks/" + deck.id)).json()).main_count,
    )
    .toBe(1);
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Añadir E2E Spark", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Añadir E2E Spark", exact: true })
    .click();
  const basic = page.getByRole("button", {
    name: "Añadir E2E Basic Island",
    exact: true,
  });
  await basic.click();
  await expect(basic).toBeVisible();
  await basic.click();
  await expect(basic).toBeVisible();
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/decks/" + deck.id)).json()).main_count,
    )
    .toBe(3);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: "test-results/deck-guided-wide.png",
    fullPage: true,
  });
  const fresh = await (await request.get("/api/decks/" + deck.id)).json();
  expect(
    fresh.entries.find((e: { zone: string }) => e.zone === "commander").name,
  ).toBe("E2E Azure Sage");
  await request.delete(`/api/decks/${deck.id}?revision=${fresh.revision}`);
});

test("importar lista exige corregir errores y conserva el maybeboard", async ({
  page,
  request,
}) => {
  await page.goto("/decks");
  await page.getByRole("button", { name: "Nuevo mazo", exact: true }).click();
  const wizard = page.getByRole("dialog");
  await expectCentered(wizard);
  await wizard.getByLabel("Nombre del mazo").fill("E2E Hedron Imported");
  await wizard
    .getByRole("combobox", { name: "Formato", exact: true })
    .selectOption("modern");
  await wizard.getByLabel("Cómo quieres empezar").selectOption("import");
  await wizard
    .getByRole("textbox", { name: "Lista de cartas", exact: true })
    .fill("Deck\n0 Sol Ring");
  await wizard.getByRole("button", { name: /Previsualizar/ }).click();
  await expect(wizard.getByText(/Cantidad fuera/)).toBeVisible();
  await wizard
    .getByRole("textbox", { name: "Lista de cartas", exact: true })
    .fill("Deck\n2 Sol Ring\nMaybeboard\n1 Sol Ring");
  await wizard.getByRole("button", { name: /Previsualizar/ }).click();
  await wizard.getByRole("button", { name: /Confirmar/ }).click();
  await expect(page).toHaveURL(/\/decks\/[a-z0-9-]+$/);
  await expect(page.getByLabel("Nombre del mazo")).toHaveValue(
    "E2E Hedron Imported",
  );
  const id = page.url().split("/").pop()!;
  const deck = await (await request.get("/api/decks/" + id)).json();
  expect(deck.main_count).toBe(2);
  expect(
    deck.entries.find((e: { zone: string }) => e.zone === "maybe").quantity,
  ).toBe(1);
  expect(deck.allocations).toHaveLength(0);
  await request.delete(`/api/decks/${id}?revision=${deck.revision}`);
});

test("biblioteca, editor visual, autoguardado, zonas, reserva y exportación", async ({
  page,
  request,
}) => {
  for (const archived of [false, true]) {
    const old = await (
      await request.get("/api/decks?archived=" + archived)
    ).json();
    for (const deck of old.items.filter((d: { name: string }) =>
      d.name.startsWith("E2E Hedron"),
    ))
      await request.delete(`/api/decks/${deck.id}?revision=${deck.revision}`);
  }
  await page.goto("/decks");
  await expect(page.getByRole("heading", { name: /^Mis mazos/ })).toBeVisible();
  await page.getByRole("button", { name: "Nuevo mazo", exact: true }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByLabel("Nombre del mazo").fill("E2E Hedron Deck");
  await wizard
    .getByRole("combobox", { name: "Formato", exact: true })
    .selectOption("custom");
  await wizard.getByRole("button", { name: "Crear mazo", exact: true }).click();
  await expect(page).toHaveURL(/\/decks\/[a-z0-9-]+$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByLabel("Nombre del mazo")).toHaveValue(
    "E2E Hedron Deck",
  );
  await page
    .getByRole("button", { name: "Añadir Sol Ring", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Añadir Sol Ring", exact: true })
    .click();
  await expect
    .poll(async () => {
      const d = await (await request.get("/api/decks/" + id)).json();
      return d.entries.find((e: { name: string }) => e.name === "Sol Ring")
        ?.quantity;
    })
    .toBe(2);
  await page.getByLabel("Aumentar Sol Ring", { exact: true }).click();
  await expect(page.locator(".entry-strip>b")).toHaveText("3");
  await page.getByLabel("Reducir Sol Ring", { exact: true }).click();
  await expect(page.locator(".entry-strip>b")).toHaveText("2");
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/deck-horizontal.png",
    fullPage: true,
  });
  const separator = page.getByRole("separator");
  await separator.focus();
  await page.keyboard.press("ArrowUp");
  await expect(separator).toHaveAttribute("aria-valuenow", "50");
  await page.getByLabel("Buscar cartas para el mazo").fill("Sol");
  await page.getByLabel("Editor vertical").click();
  await expect(page.getByLabel("Buscar cartas para el mazo")).toHaveValue(
    "Sol",
  );
  await page.getByLabel("Aumentar Sol Ring", { exact: true }).click();
  await page.getByLabel("Deshacer", { exact: true }).click();
  await expect(page.locator(".entry-strip>b")).toHaveText("2");
  await page.getByLabel("Rehacer", { exact: true }).click();
  await expect(page.locator(".entry-strip>b")).toHaveText("3");
  await page.getByLabel("Reducir Sol Ring", { exact: true }).click();
  await page.locator('summary[aria-label="Acciones de Sol Ring"]').click();
  await page
    .getByLabel("Mover Sol Ring", { exact: true })
    .selectOption("maybe");
  await page.getByRole("button", { name: /^Maybeboard/ }).click();
  await expect(page.locator(".entry-strip>b")).toHaveText("2");
  await page.locator('summary[aria-label="Acciones de Sol Ring"]').click();
  await page.getByLabel("Mover Sol Ring", { exact: true }).selectOption("main");
  await page.getByRole("button", { name: /^Mazo principal/ }).click();
  await expect
    .poll(async () => {
      const d = await (await request.get("/api/decks/" + id)).json();
      return d.entries.filter((e: { zone: string }) => e.zone === "main")
        .length;
    })
    .toBe(1);
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/deck-vertical.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Montar mazo", exact: true }).click();
  const physical = page.getByRole("dialog");
  await expectCentered(physical);
  await expect(
    physical.getByText("Tienes las copias necesarias.", { exact: false }),
  ).toBeVisible();
  await expect(physical.locator("input").first()).not.toBeVisible();
  await page.screenshot({ path: "test-results/deck-auto-assembly.png" });
  await physical.getByRole("button", { name: "Marcar como montado" }).click();
  await expect(page.locator(".deck-save-state .deck-status")).toHaveText(
    "Montado",
  );
  await page.getByRole("button", { name: "Instantánea", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Instantáneas de la lista" }),
  ).toBeVisible();
  await page.locator(".deck-export summary").click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Texto genérico · todas las zonas" })
    .click();
  expect((await download).suggestedFilename()).toContain("E2E Hedron Deck");
  await page.getByRole("button", { name: /^Análisis/ }).click();
  await expect(page.locator(".deck-hover-preview")).toHaveCount(0);
  await page.locator(".deck-export summary").click();
  await page.mouse.move(0, 0);
  await expect(
    page.getByRole("img", { name: "Curva de maná del mazo" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/deck-analysis.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Volver a mis mazos" }).click();
  await expect(
    page.getByRole("heading", { name: "E2E Hedron Deck", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Duplicar E2E Hedron Deck", { exact: true }).click();
  await expect(page.getByLabel("Nombre del mazo")).toHaveValue(
    "E2E Hedron Deck · copia",
  );
  const copyId = page.url().split("/").pop()!;
  expect(
    (await (await request.get("/api/decks/" + copyId)).json()).allocations,
  ).toHaveLength(0);
  await page.getByRole("button", { name: "Volver a mis mazos" }).click();
  await page
    .getByLabel("Eliminar E2E Hedron Deck · copia", { exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "E2E Hedron Deck · copia", exact: true }),
  ).toHaveCount(0);
  const fresh = await (await request.get("/api/decks/" + id)).json();
  await request.delete(`/api/decks/${id}?revision=${fresh.revision}`);
});
test("editor y biblioteca en móvil sin desbordamiento", async ({
  page,
  request,
}) => {
  const response = await request.post("/api/decks", {
    data: { name: "E2E Hedron Mobile", format: "commander" },
  });
  const deck = await response.json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/decks/" + deck.id);
  await expect(page.getByLabel("Nombre del mazo")).toHaveValue(
    "E2E Hedron Mobile",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/deck-mobile.png",
    fullPage: true,
  });
  await page.getByLabel("Editor vertical").click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Volver a mis mazos" }).click();
  await expect(page.getByRole("heading", { name: /^Mis mazos/ })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const fresh = await (await request.get("/api/decks/" + deck.id)).json();
  await request.delete(`/api/decks/${deck.id}?revision=${fresh.revision}`);
});
