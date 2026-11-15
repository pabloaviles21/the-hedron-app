import { afterEach, describe, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
  act,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PrintingStack from "./PrintingStack";
import FavoritesCarousel, { orbitPosition } from "./FavoritesCarousel";
import Dashboard from "../Dashboard";
import Collection from "../Collection";
import type { Copy, CollectionCardData } from "../types";

const card: CollectionCardData = {
  id: "oracle",
  name: "Sol Ring",
  copies: 3,
  printings: 2,
  cmc: 1,
  value: 5,
  price: 2,
  unpriced: 0,
  matched: 3,
  image: null,
  favorite: true,
};
const copy: Copy = {
  id: 1,
  printing_id: "first",
  quantity: 1,
  language: "en",
  condition: "NM",
  finish: "nonfoil",
  folder: "Main",
  set_code: "cmm",
  set_name: "Commander Masters",
  number: "410",
  rarity: "uncommon",
  image: null,
  faces: [],
  unit_price: 2,
  value: 2,
  updated_at: "2026-11-14",
};
function wrap(element: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}
function motion(reduced = false) {
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("The Hedron", () => {
  it("se mueve en cada fotograma y no se detiene al pasar el ratón", () => {
    motion();
    let next = 0;
    const frames = new Map<number, FrameRequestCallback>();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.set(++next, callback);
      return next;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    const tick = (time: number) =>
      act(() => {
        const callbacks = [...frames.values()];
        frames.clear();
        callbacks.forEach((callback) => callback(time));
      });
    const { container, rerender } = render(
      <FavoritesCarousel
        cards={[card, { ...card, id: "second" }]}
        onOpen={vi.fn()}
      />,
    );
    const orbit = container.querySelector(".orbit-card") as HTMLElement;
    tick(0);
    const initial = orbit.style.transform;
    tick(16);
    expect(orbit.style.transform).not.toBe(initial);
    const beforeHover = orbit.style.transform;
    fireEvent.mouseEnter(
      screen.getByRole("region", { name: "Carrusel de cartas favoritas" }),
    );
    tick(32);
    expect(orbit.style.transform).not.toBe(beforeHover);
    rerender(
      <FavoritesCarousel
        cards={[card, { ...card, id: "second" }]}
        onOpen={vi.fn()}
        modalOpen
      />,
    );
    const paused = orbit.style.transform;
    tick(1000);
    expect(orbit.style.transform).toBe(paused);
    rerender(
      <FavoritesCarousel
        cards={[card, { ...card, id: "second" }]}
        onOpen={vi.fn()}
      />,
    );
    tick(1100);
    tick(1116);
    expect(orbit.style.transform).not.toBe(paused);
  });
  it("cierra la órbita sin saltos al completar una vuelta", () => {
    const before = orbitPosition(0, 7, Math.PI * 2 - 0.00001, 1000);
    const after = orbitPosition(0, 7, 0.00001, 1000);
    expect(Math.abs(before.x - after.x)).toBeLessThan(0.01);
    expect(before.z).toBeCloseTo(after.z, 5);
  });
  it("apila cada impresión una vez y permite seleccionar la del borde", () => {
    const select = vi.fn();
    render(
      <PrintingStack
        copies={[
          copy,
          { ...copy, id: 2, condition: "good" },
          {
            ...copy,
            id: 3,
            printing_id: "second",
            set_code: "c21",
            set_name: "Commander 2021",
            number: "263",
          },
        ]}
        selectedIndex={0}
        back={false}
        onSelect={select}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      screen.getByLabelText("Ver impresión Commander 2021 C21 #263"),
    );
    expect(select).toHaveBeenCalledWith(2);
  });
  it("muestra el santuario vacío sin métricas ni cartas inventadas", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ items: [], total: 0, page: 1, page_size: 12 }),
      })),
    );
    wrap(<Dashboard />);
    await screen.findByRole("heading", {
      name: "Hay cartas que se quedan contigo.",
    });
    expect(
      screen.queryByRole("link", { name: "Entrar en mi colección" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Copias en colección")).not.toBeInTheDocument();
    expect(screen.queryByText("CADA CARTA, UN MUNDO")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Un refugio para las cartas que cuentan tu historia."),
    ).not.toBeInTheDocument();
    expect(
      document.querySelector(".home-relic .hedron-mark"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Carrusel de cartas favoritas" }),
    ).not.toBeInTheDocument();
  });
  it("presenta favoritas en el carrusel y abre su ficha", async () => {
    motion();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ items: [card], total: 1, page: 1, page_size: 12 }),
      })),
    );
    wrap(<Dashboard />);
    expect(
      await screen.findByRole("button", { name: "Ver favorita Sol Ring" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Valor estimado")).not.toBeInTheDocument();
  });
  it("permite abrir cartas y respeta el movimiento reducido sin controles inferiores", () => {
    motion(true);
    const open = vi.fn();
    render(
      <FavoritesCarousel
        cards={[card, { ...card, id: "second", name: "Otra carta" }]}
        onOpen={open}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Ver favorita Sol Ring" }),
    );
    expect(open).toHaveBeenCalledWith("oracle");
    expect(
      screen.queryByLabelText("Reanudar carrusel"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Ver carta")).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Carrusel de cartas favoritas" }),
    ).toHaveClass("is-still");
  });
  it("guarda una favorita desde el grid sin abrir la modal", async () => {
    let favorite = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => ({
        ok: true,
        json: async () => {
          if (path.endsWith("/favorite")) {
            favorite = JSON.parse(init!.body as string).favorite;
            return { favorite };
          }
          if (path.includes("/collection"))
            return {
              items: [{ ...card, favorite }],
              total: 1,
              page: 1,
              page_size: 36,
            };
          return {
            folders: [],
            languages: [],
            conditions: [],
            finishes: [],
            sets: [],
            types: [],
            subtypes: [],
            formats: [],
            rarities: [],
          };
        },
      })),
    );
    wrap(<Collection />);
    fireEvent.click(
      await screen.findByLabelText("Añadir a favoritas: Sol Ring"),
    );
    await waitFor(() =>
      expect(
        screen.getByLabelText("Quitar de favoritas: Sol Ring"),
      ).toHaveAttribute("aria-pressed", "true"),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Quitar de favoritas: Sol Ring"));
    await screen.findByLabelText("Añadir a favoritas: Sol Ring");
    expect(screen.getByLabelText("Coincidencia")).toHaveValue("exact");
  });
});
