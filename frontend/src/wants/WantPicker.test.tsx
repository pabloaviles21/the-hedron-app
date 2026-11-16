import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import WantPicker from "./WantPicker";
import type { Want } from "./types";

vi.mock("../decks/DeckDialog", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("searches Scryfall without a checkbox and adds an unowned printing only to Wants", async () => {
  const want = { id: "fixture", revision: 1 } as Want;
  const fetcher = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes("/inventory/catalog")
        ? {
            items: [
              {
                id: "unowned",
                card_id: "oracle-unowned",
                name: "New Want",
                set_code: "test",
                set_name: "Fixture",
                number: "1",
                language: "en",
                image: null,
                finishes: ["nonfoil"],
                prices: { eur: "2.00" },
              },
            ],
            has_more: false,
            warning: null,
          }
        : { ...want, revision: 2 },
  }));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const added = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <WantPicker want={want} onAdded={added} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Buscar carta"), {
    target: { value: "New Want" },
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Ver impresiones de New Want" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Elegir New Want test 1 en" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Añadir a Wants" }));
  await waitFor(() => expect(added).toHaveBeenCalled());
  expect(fetcher.mock.calls.some(([url]) => url.includes("online=true"))).toBe(
    true,
  );
  expect(fetcher.mock.calls.some(([url]) => url.includes("unique=cards"))).toBe(
    true,
  );
  expect(
    fetcher.mock.calls.some(([url]) => url.includes("card_id=oracle-unowned")),
  ).toBe(true);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.some(([url]) =>
        String(url).endsWith("/wants/fixture/entries"),
      ),
  ).toBe(true);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.some(([url]) => String(url).endsWith("/inventory/additions")),
  ).toBe(false);
  client.clear();
});
