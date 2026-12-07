import { test, expect } from "@playwright/test";
const csv =
  "Name,Quantity,Set code,Collector number,Foil,Language,Condition,Binder Name,Binder Type\nSol Ring,3,cmm,410,normal,en,near_mint,Pruebas E2E,collection\nSol Ring,1,c21,263,normal,en,near_mint,Pruebas E2E,collection";
test("importación real, grid, filtros, modal, persistencia e idempotencia", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("Browser error:", error.message);
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "The Hedron", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Importar colección", exact: true })
    .click();
  await expect(page).toHaveURL(/\/import$/);
  await expect(
    page.getByRole("heading", { name: /^Importar colección/ }),
  ).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({
    name: "fixture-scryfall-real.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Previsualizar importación" }).click();
  await expect(
    page.getByRole("button", { name: "Confirmar importación" }),
  ).toBeEnabled({ timeout: 50000 });
  await page.getByRole("button", { name: "Confirmar importación" }).click();
  await expect(
    page.getByRole("heading", { name: "Colección actualizada" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Explorar mis cartas" }).click();
  await expect(
    page.getByRole("button", { name: "Ver Sol Ring" }),
  ).toBeVisible();
  await expect(page.getByText("2 impresiones")).toBeVisible();
  // Verify the stored image URL; an unavailable CDN uses the supported offline placeholder.
  await expect(page.locator(".collection-card img").first()).toHaveAttribute(
    "src",
    /^https:\/\/cards\.scryfall\.io\//,
  );
  await expect(page.getByText("×4")).toBeVisible();
  const group = (await (await request.get("/api/collection")).json()).items[0];
  await request.post(`/api/cards/${group.id}/favorite`, {
    data: { favorite: false },
  });
  await page.getByRole("button", { name: "Ver Sol Ring" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator(".front-printing img")).toHaveAttribute(
    "src",
    /^https:\/\/cards\.scryfall\.io\//,
  );
  await expect(page.locator(".stack-card")).toHaveCount(2);
  const stackBox = await page.locator(".printing-stack").boundingBox();
  const frontBox = await page.locator(".front-printing").boundingBox();
  const infoBox = await page.locator(".modal-info").boundingBox();
  expect(frontBox!.width).toBeLessThan(stackBox!.width);
  expect(frontBox!.x + frontBox!.width).toBeLessThan(infoBox!.x);
  const rear = page.locator(".stack-card").nth(1);
  const rearLabel = await rear.getAttribute("aria-label");
  const box = await rear.boundingBox();
  await rear.click({ position: { x: box!.width - 6, y: box!.height / 2 } });
  await expect(page.locator(".front-printing")).toHaveAttribute(
    "aria-label",
    rearLabel!,
  );
  await page
    .getByRole("dialog")
    .getByLabel("Añadir a favoritas: Sol Ring")
    .click();
  await expect(
    page.getByRole("dialog").getByLabel("Quitar de favoritas: Sol Ring"),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/card-modal.png" });
  await page.getByRole("tab", { name: "Mis copias" }).click();
  await expect(page.locator(".copy-row")).toHaveCount(2);
  await page.getByRole("tab", { name: "Legalidades" }).click();
  await expect(
    page.getByText("Restringida", { exact: true }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByRole("link", { name: "Inicio", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Ver favorita Sol Ring" }),
  ).toBeVisible();
  await expect(page.getByText("Copias en colección")).not.toBeVisible();
  await page.screenshot({
    path: "test-results/hedron-favorites.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Mi colección", exact: true })
    .first()
    .click();
  await page.getByLabel("Buscar por nombre").fill("no existe esta carta");
  await expect(
    page.getByRole("heading", { name: "Ninguna carta coincide" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Limpiar filtros" }).first().click();
  await expect(
    page.getByRole("button", { name: "Ver Sol Ring" }),
  ).toBeVisible();
  await page.getByLabel("Verde", { exact: true }).click();
  await expect(page).toHaveURL(/colors=G/);
  await page.reload();
  await expect(page.getByLabel("Verde", { exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Limpiar filtros" }).first().click();
  await page.screenshot({
    path: "test-results/collection-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/collection-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const form = {
    multipart: {
      file: {
        name: "same.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv),
      },
    },
  };
  const preview = await request.post("/api/imports/preview", form);
  const data = await preview.json();
  expect(data.new_copies).toBe(0);
  expect(data.removed_copies).toBe(0);
  const confirm = await request.post("/api/imports/confirm", {
    data: { id: data.id },
  });
  expect(confirm.ok()).toBe(true);
  expect((await (await request.get("/api/stats")).json()).copies).toBe(4);
  expect(errors).toEqual([]);
});

test("CSV completo se descarga aunque la vista esté filtrada", async ({
  page,
  request,
}) => {
  const expected = await request.get("/api/collection/export");
  expect(expected.ok()).toBe(true);
  await page.goto("/collection?q=NoExisteExportFixture");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exportar CSV completo", exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("the-hedron-coleccion.csv");
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  expect(Buffer.concat(chunks).equals(await expected.body())).toBe(true);
  expect(Buffer.concat(chunks).toString("utf8")).toContain("Sol Ring");
});

test("inicio, importación y ajustes en escritorio y móvil", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const [path, title] of [
      ["/", "The Hedron"],
      ["/import", "Importar colección"],
      ["/settings", "Ajustes"],
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: new RegExp(title) }).first(),
      ).toBeVisible();
      if (path === "/settings")
        await expect(page.getByText("SQLite · conectada")).toBeVisible();
      await page.screenshot({
        path: `test-results/${path === "/" ? "inicio" : path.slice(1)}-${viewport.width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }
  }
});

test("órbita continua con cinco favoritas, pausa y cabecera simplificada", async ({
  page,
  request,
}) => {
  const card = (await (await request.get("/api/collection")).json()).items[0];
  const items = Array.from({ length: 5 }, (_, index) => ({
    ...card,
    id: `visual-fixture-${index}`,
    name: `Carta de prueba ${index + 1}`,
    favorite: true,
  }));
  await page.route("**/api/favorites?*", (route) =>
    route.fulfill({ json: { items, total: 5, page: 1, page_size: 12 } }),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.locator(".orbit-card")).toHaveCount(5);
  await expect(page.locator(".home-relic .hedron-mark")).toBeVisible();
  await expect(page.getByText("CADA CARTA, UN MUNDO")).toHaveCount(0);
  await expect(page.locator(".sanctum-link")).toHaveCount(0);
  const carousel = page.getByRole("region", {
    name: "Carrusel de cartas favoritas",
  });
  await carousel.hover();
  await expect(carousel).toHaveAttribute("data-motion", "running");
  const samples = await page
    .locator(".orbit-card")
    .first()
    .evaluate(
      (element) =>
        new Promise<string[]>((resolve) => {
          const values: string[] = [];
          const sample = () => {
            values.push((element as HTMLElement).style.transform);
            if (values.length === 8) resolve(values);
            else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        }),
    );
  expect(new Set(samples).size).toBeGreaterThan(5);
  await expect(page.getByLabel("Pausar carrusel")).toHaveCount(0);
  await expect(
    page.locator(
      ".home-actions, .home-footnote, .favorite-cap, .carousel-controls",
    ),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/hedron-carousel-fixture.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/hedron-carousel-fixture-mobile.png",
    fullPage: true,
  });
  await expect(carousel).toHaveAttribute("data-motion", "running");
});

test("filtros a la derecha, altura completa al bajar y cajón móvil", async ({
  page,
  request,
}) => {
  const card = (await (await request.get("/api/collection")).json()).items[0];
  const items = Array.from({ length: 36 }, (_, index) => ({
    ...card,
    id: `grid-fixture-${index}`,
    name: `Carta de prueba ${index + 1}`,
  }));
  await page.route("**/api/collection*", (route) =>
    route.fulfill({ json: { items, total: 36, page: 1, page_size: 36 } }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/collection");
  await expect(page.locator(".collection-card")).toHaveCount(36);
  const filters = page.locator(".filters");
  const resultsBox = await page.locator(".results").boundingBox();
  const filterBox = await filters.boundingBox();
  expect(filterBox!.x).toBeGreaterThan(resultsBox!.x + resultsBox!.width);
  await page.evaluate(() => window.scrollTo(0, 800));
  await expect
    .poll(async () => Math.round((await filters.boundingBox())!.height))
    .toBeGreaterThan(830);
  const scrolled = await filters.boundingBox();
  expect(scrolled!.y).toBeGreaterThanOrEqual(14);
  expect(scrolled!.y + scrolled!.height).toBeLessThanOrEqual(885);
  await page
    .locator(".filter-scroll")
    .evaluate((node) => (node.scrollTop = node.scrollHeight));
  const price = await page.getByLabel("Cartas sin precio").boundingBox();
  expect(price!.y + price!.height).toBeLessThan(scrolled!.y + scrolled!.height);
  await page.getByLabel("Cartas sin precio").selectOption("exclude");
  await expect(page.locator(".results")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".collection-card")).toHaveCount(36);
  const afterFilter = await filters.boundingBox();
  expect(afterFilter!.y).toBeLessThan(20);
  expect(afterFilter!.y + afterFilter!.height).toBeLessThanOrEqual(885);
  await page.screenshot({ path: "test-results/filters-right-scrolled.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("dialog", { name: "Filtros de colección" }),
  ).toBeVisible();
  await page
    .locator(".filter-scroll")
    .evaluate((node) => (node.scrollTop = node.scrollHeight));
  const mobilePrice = await page.getByLabel("Cartas sin precio").boundingBox();
  expect(mobilePrice!.y + mobilePrice!.height).toBeLessThan(834);
  await page.screenshot({ path: "test-results/filters-mobile.png" });
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Filtros de colección" }),
  ).toHaveCount(0);
  await expect(
    page.locator('[aria-controls="collection-filters"]'),
  ).toHaveAttribute("aria-expanded", "false");
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
});
