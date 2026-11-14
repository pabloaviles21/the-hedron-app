import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import PriceRefreshNotice from "./PriceRefreshNotice";
import Settings from "../Settings";
import { api } from "../api";
import type { PriceSyncStatus } from "../priceSync";

const running: PriceSyncStatus = {
  printings_cached: 150,
  last_update: null,
  busy: true,
  running: true,
  total: 150,
  processed: 75,
  updated: 75,
  started_at: "2026-11-15T10:00:00Z",
  finished_at: null,
  last_successful_refresh: null,
  last_refresh_error: null,
  automatic_refresh: true,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps collection visible during refresh and reloads its prices on completion", async () => {
  let price = 2;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (url === "/api/collection" ? { price } : running),
    })),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function CollectionPrice() {
    const { data } = useQuery({
      queryKey: ["collection"],
      queryFn: () => api<{ price: number }>("/collection"),
    });
    return <p>Precio de la carta: {data?.price}</p>;
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PriceRefreshNotice />
        <CollectionPrice />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Precio de la carta: 2")).toBeInTheDocument();
  expect(await screen.findByText(/75 \/ 150 impresiones/)).toBeInTheDocument();
  price = 9;
  act(() =>
    client.setQueryData(["scryfall"], {
      ...running,
      running: false,
      busy: false,
      updated: 150,
      processed: 150,
      finished_at: "2026-11-15T10:00:10Z",
      last_successful_refresh: "2026-11-15T10:00:10Z",
    }),
  );
  expect(await screen.findByText("Precio de la carta: 9")).toBeInTheDocument();
  expect(screen.queryByText(/Renovando precios/)).not.toBeInTheDocument();
  client.clear();
});

it("starts a manual background refresh from Settings and shows progress", async () => {
  const idle = {
    ...running,
    busy: false,
    running: false,
    total: 0,
    processed: 0,
    updated: 0,
  };
  const fetcher = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes("/refresh/start")
        ? running
        : url.endsWith("/health")
          ? {
              status: "ok",
              version: "0.1.0",
              data_directory: "fixture",
              last_import: null,
            }
          : idle,
  }));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <Settings />
    </QueryClientProvider>,
  );
  const button = await screen.findByRole("button", {
    name: "Actualizar metadatos y precios",
  });
  await waitFor(() => expect(button).not.toBeDisabled());
  fireEvent.click(button);
  expect(
    await screen.findByRole("progressbar", {
      name: "Actualización de precios",
    }),
  ).toHaveAttribute("value", "75");
  expect(screen.getByRole("button", { name: "Actualizando…" })).toBeDisabled();
  expect(fetcher).toHaveBeenCalledWith(
    "/api/scryfall/refresh/start?force=true",
    { method: "POST" },
  );
  client.clear();
});
