import { afterEach, expect, it, vi } from "vitest";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useDeckEditor } from "./useDeckEditor";
import type { DeckDetail } from "./types";
const base = {
  id: "test",
  name: "Inicial",
  format: "custom",
  description: "",
  stored_status: "draft",
  status: "draft",
  cover_id: null,
  settings: {},
  entries: [],
  revision: 1,
} as unknown as DeckDetail;
function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {children}
    </QueryClientProvider>
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("encola los cambios durante un guardado y usa la revisión nueva", async () => {
  let release: (value: unknown) => void = () => {};
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: string, init?: RequestInit) => {
      if (init?.method !== "PUT") return { ok: true, json: async () => base };
      const body = JSON.parse(init.body as string);
      writes.push(body);
      if (writes.length === 1)
        return new Promise((resolve) => {
          release = resolve;
        });
      return {
        ok: true,
        json: async () => ({ ...base, ...body, revision: body.revision + 1 }),
      };
    }),
  );
  const { result } = renderHook(() => useDeckEditor("test"), { wrapper });
  await waitFor(() => expect(result.current.draft?.name).toBe("Inicial"));
  act(() => result.current.edit((d) => ({ ...d, name: "Primero" })));
  let saving: Promise<DeckDetail | null>;
  act(() => {
    saving = result.current.flush();
  });
  await waitFor(() => expect(writes).toHaveLength(1));
  act(() => result.current.edit((d) => ({ ...d, name: "Segundo" })));
  await act(async () => {
    release({
      ok: true,
      json: async () => ({ ...base, name: "Primero", revision: 2 }),
    });
    await saving;
  });
  expect(writes).toHaveLength(2);
  expect(writes[1].revision).toBe(2);
  expect(writes[1].name).toBe("Segundo");
  expect(result.current.remote?.revision).toBe(3);
  act(() => result.current.undo());
  expect(result.current.draft?.name).toBe("Primero");
  act(() => result.current.redo());
  expect(result.current.draft?.name).toBe("Segundo");
  await waitFor(() => expect(result.current.status).toBe("saved"));
});
it("conserva el borrador si otra ventana cambió la revisión", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? {
            ok: false,
            status: 409,
            json: async () => ({ detail: "El mazo cambió en otra ventana" }),
          }
        : { ok: true, json: async () => base },
    ),
  );
  const { result } = renderHook(() => useDeckEditor("test"), { wrapper });
  await waitFor(() => expect(result.current.draft).not.toBeNull());
  act(() =>
    result.current.edit((d) => ({ ...d, name: "Mi cambio pendiente" })),
  );
  await act(async () => {
    await result.current.flush().catch(() => {});
  });
  expect(result.current.status).toBe("error");
  expect(result.current.error).toContain("otra ventana");
  expect(result.current.draft?.name).toBe("Mi cambio pendiente");
});
