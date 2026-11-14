import { test, expect } from "@playwright/test";

test("retirar copias desde la ficha avisa de reservas y permite eliminar toda la carta", async ({
  page,
  request,
}) => {
  const group = (
    await (await request.get("/api/collection?q=Sol%20Ring")).json()
  ).items[0];
  const detail = await (await request.get("/api/cards/" + group.id)).json();
  const physical = detail.copies.find(
    (c: { set_code: string }) => c.set_code === "cmm",
  );
  let deck = await (
    await request.post("/api/decks", {
      data: { name: "E2E Removal Reserved", format: "custom" },
    })
  ).json();
  deck = await (
    await request.put("/api/decks/" + deck.id, {
      data: {
        name: deck.name,
        format: "custom",
        revision: deck.revision,
        entries: [{ card_id: group.id, quantity: 3 }],
      },
    })
  ).json();
  deck = await (
    await request.post(`/api/decks/${deck.id}/allocations`, {
      data: {
        revision: deck.revision,
        assemble: true,
        allocations: [
          { entry_id: deck.entries[0].id, item_id: physical.id, quantity: 3 },
        ],
      },
    })
  ).json();
  expect(deck.status).toBe("assembled");
  expect(
    (
      await request.post("/api/inventory/additions", {
        data: {
          id: crypto.randomUUID(),
          printing_id: "e2e-guided-print-leader",
          quantity: 1,
          folder: "E2E Removal",
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/collection?page_size=1&page=2");
  await page.getByRole("button", { name: "Ver Sol Ring", exact: true }).click();
  await page.getByRole("tab", { name: "Mis copias", exact: true }).click();
  const row = page
    .locator(".owned-copy-entry")
    .filter({ hasText: "Commander Masters" });
  await row.getByRole("button", { name: /^Retirar copias/ }).click();
  let confirmation = page.getByRole("dialog", {
    name: "Retirar copias",
    exact: true,
  });
  await expect(confirmation).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmation).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Sol Ring", exact: true }),
  ).toBeVisible();
  await row.getByRole("button", { name: /^Retirar copias/ }).click();
  confirmation = page.getByRole("dialog", {
    name: "Retirar copias",
    exact: true,
  });
  await expect(
    confirmation.getByText(deck.name, { exact: true }),
  ).toBeVisible();
  await expect(
    confirmation.getByRole("button", {
      name: "Confirmar retirada",
      exact: true,
    }),
  ).toBeDisabled();
  await confirmation
    .getByRole("spinbutton", { name: "Cantidad a retirar", exact: true })
    .fill("1");
  await confirmation
    .getByRole("checkbox", {
      name: "Entiendo que estas reservas quedarán en conflicto",
      exact: true,
    })
    .check();
  await page.screenshot({
    path: "test-results/removal-reserved-confirm.png",
    fullPage: true,
  });
  await confirmation
    .getByRole("button", { name: "Confirmar retirada", exact: true })
    .click();
  await expect(confirmation).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/collection?q=Sol%20Ring")).json())
          .items[0].copies,
    )
    .toBe(3);
  expect(
    (await (await request.get("/api/decks/" + deck.id)).json()).status,
  ).toBe("conflict");
  await page
    .getByRole("button", {
      name: "Eliminar carta de mi colección",
      exact: true,
    })
    .click();
  confirmation = page.getByRole("dialog", {
    name: "Eliminar carta de la colección",
    exact: true,
  });
  await expect(confirmation.getByText(/3 copias en total/)).toBeVisible();
  await confirmation
    .getByRole("checkbox", {
      name: "Entiendo que estas reservas quedarán en conflicto",
      exact: true,
    })
    .check();
  await confirmation
    .getByRole("button", { name: "Eliminar todas mis copias", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Ver Sol Ring", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Ver E2E Azure Sage", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
  const updated = await (await request.get("/api/decks/" + deck.id)).json();
  expect(updated.allocations[0].item_id).toBe(physical.id);
  expect(
    (await (await request.get("/api/wants/" + updated.want_list_id)).json())
      .copies,
  ).toBe(3);
  await request.delete(`/api/decks/${deck.id}?revision=${updated.revision}`);
  const csv =
    "Name,Quantity,Set code,Collector number,Foil,Language,Condition,Binder Name,Binder Type\nSol Ring,3,cmm,410,normal,en,near_mint,Pruebas E2E,collection\nSol Ring,1,c21,263,normal,en,near_mint,Pruebas E2E,collection";
  for (const content of [
    csv +
      "\nE2E Azure Sage,1,e2e,leader,normal,en,near_mint,E2E Removal,collection",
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
