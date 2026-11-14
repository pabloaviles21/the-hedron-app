import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import CollectionCard from "./CollectionCard";
import CardDetailModal from "./CardDetailModal";
import Collection from "../Collection";
import ImportPage from "../Import";
const card = {
  id: "o1",
  name: "Sol Ring",
  cmc: 1,
  copies: 3,
  printings: 2,
  value: 4,
  unpriced: 1,
  price: 2,
  matched: 3,
  image: null,
};
const detail = {
  ...card,
  color_identity: [],
  legalities: { commander: "legal", vintage: "restricted" },
  scryfall_uri: "https://scryfall.com",
  oracle_text: "Add mana.",
  type_line: "Artifact",
  copies: [
    {
      id: 1,
      printing_id: "p1",
      quantity: 3,
      language: "en",
      condition: "NM",
      finish: "nonfoil",
      folder: "Main",
      set_code: "cmm",
      set_name: "Commander Masters",
      number: "1",
      rarity: "uncommon",
      image: null,
      faces: [],
      unit_price: 2,
      value: 6,
      updated_at: "2026-01-01",
    },
  ],
};
function wrap(element: React.ReactNode, route = "/") {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[route]}>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function mockApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => ({
      ok: true,
      json: async () =>
        input.includes("/cards/")
          ? detail
          : input.includes("/collection")
            ? { items: [card], total: 1, page: 1, page_size: 36 }
            : input.includes("/filters")
              ? {
                  sets: [],
                  types: [],
                  subtypes: [],
                  formats: [],
                  rarities: [],
                  folders: [],
                  languages: [],
                  conditions: [],
                  finishes: [],
                }
              : [],
    })),
  );
}
describe("explorador", () => {
  it("renderiza inventario, valor parcial y abre carta", () => {
    const onClick = vi.fn();
    wrap(<CollectionCard card={card} onClick={onClick} />);
    expect(
      screen.getByRole("heading", { name: "Sol Ring" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Valor parcial/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver Sol Ring" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
  it("abre detalles, cambia pestaña, navega y cierra con Escape", async () => {
    mockApi();
    const close = vi.fn(),
      next = vi.fn();
    wrap(<CardDetailModal id="o1" onClose={close} onNext={next} />);
    await screen.findByRole("heading", { name: "Sol Ring" });
    fireEvent.click(screen.getByRole("tab", { name: "Legalidades" }));
    expect(screen.getByText("Restringida")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Carta siguiente"));
    expect(next).toHaveBeenCalledOnce();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalledOnce();
  });
  it("cierra con X y al pulsar fuera", async () => {
    mockApi();
    const close = vi.fn();
    wrap(<CardDetailModal id="o1" onClose={close} />);
    await screen.findByRole("heading", { name: "Sol Ring" });
    fireEvent.click(screen.getByLabelText("Cerrar"));
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement!);
    expect(close).toHaveBeenCalledTimes(2);
  });
  it("muestra grid, aplica filtro y permite limpiarlo", async () => {
    mockApi();
    wrap(<Collection />);
    await screen.findByRole("button", { name: "Ver Sol Ring" });
    fireEvent.click(screen.getByLabelText("Verde"));
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(([url]) => String(url).includes("colors=G")),
      ).toBe(true),
    );
    fireEvent.click(screen.getByText("Limpiar filtros"));
    await waitFor(() =>
      expect(screen.getByLabelText("Verde")).toHaveAttribute(
        "aria-pressed",
        "false",
      ),
    );
  });
  it("muestra skeleton y errores de conexión", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 503,
        json: async () => ({ detail: "Backend sin conexión" }),
      })),
    );
    wrap(<Collection />);
    expect(screen.getByLabelText("Cargando colección")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Backend sin conexión",
    );
  });
  it("exige previsualizar antes de confirmar", async () => {
    mockApi();
    wrap(<ImportPage />);
    expect(screen.getByText("Previsualizar importación")).toBeDisabled();
    expect(screen.queryByText("Confirmar importación")).not.toBeInTheDocument();
    fireEvent.change(document.querySelector("input[type=file]")!, {
      target: {
        files: [
          new File(["Name,Quantity"], "collection.csv", { type: "text/csv" }),
        ],
      },
    });
    expect(screen.getByText("Previsualizar importación")).toBeEnabled();
  });
  it("envía el modo sin conexión y muestra el resumen de caché", async () => {
    const preview = {
      id: "test",
      recognized_rows: 1,
      recognized_copies: 1,
      new_copies: 1,
      removed_copies: 0,
      modified_quantities: 0,
      errors: [],
      unresolved: [],
      excluded: [],
      folders: ["Main"],
      can_confirm: true,
      resolution: {
        unique_ids: 1,
        cached: 1,
        downloaded: 0,
        requests: 0,
        cache_only: true,
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => ({
        ok: true,
        json: async () =>
          input.includes("/preview")
            ? preview
            : input.includes("/filters")
              ? { folders: [] }
              : [],
      })),
    );
    wrap(<ImportPage />);
    fireEvent.change(document.querySelector("input[type=file]")!, {
      target: { files: [new File(["Name,Quantity"], "test.csv")] },
    });
    fireEvent.click(
      screen.getByLabelText(
        "Usar solo la caché local (sin consultar Scryfall)",
      ),
    );
    fireEvent.click(screen.getByText("Previsualizar importación"));
    await screen.findByText(/1 impresiones en caché/);
    const call = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).includes("/preview"));
    expect((call?.[1]?.body as FormData).get("cache_only")).toBe("true");
    expect(screen.getByText("Confirmar importación")).toBeEnabled();
  });
});
