import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AddCollectionCards from "./AddCollectionCards";

vi.mock("../decks/DeckDialog", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("always searches Scryfall and submits an existing folder chosen from a real select", async () => {
  const fetcher = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes("/filters/options")
        ? { folders: ["Archivo", "Intercambio"], conditions: [] }
        : url.includes("/inventory/catalog")
          ? {
              items: [
                {
                  id: "new-print",
                  name: "New Card",
                  image: null,
                  set_name: "Fixture",
                  set_code: "test",
                  number: "1",
                  language: "en",
                  finishes: ["nonfoil"],
                },
              ],
              has_more: false,
              warning: null,
            }
          : { quantity: 1 },
  }));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const added = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <AddCollectionCards onClose={vi.fn()} onAdded={added} />
    </QueryClientProvider>,
  );
  expect(
    screen.queryByRole("checkbox", { name: "Buscar también en Scryfall" }),
  ).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Nombre de la carta"), {
    target: { value: "New Card" },
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Elegir New Card test 1 en" }),
  );
  const folder = screen.getByRole("combobox", { name: "Carpeta" });
  expect(folder.tagName).toBe("SELECT");
  fireEvent.change(folder, { target: { value: "Intercambio" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Añadir a mi colección" }),
  );
  await waitFor(() => expect(added).toHaveBeenCalled());
  expect(fetcher.mock.calls.some(([url]) => url.includes("online=true"))).toBe(
    true,
  );
  const addition = vi
    .mocked(fetch)
    .mock.calls.find(([url]) => String(url).endsWith("/inventory/additions"));
  expect(JSON.parse(addition![1]!.body as string).folder).toBe("Intercambio");
  client.clear();
});
