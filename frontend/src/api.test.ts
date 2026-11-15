import { afterEach, expect, it, vi } from "vitest";
import { api } from "./api";

afterEach(() => vi.unstubAllGlobals());

it("explains a lost local connection without blaming Scryfall", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
  );
  await expect(api("/decks/test/catalog")).rejects.toThrow(
    "No se pudo conectar con The Hedron",
  );
});
it("preserves intentional cancellation so stale searches do not become errors", async () => {
  const error = new DOMException("Cancelled", "AbortError");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(error));
  await expect(api("/decks/test/catalog")).rejects.toBe(error);
});
it("preserves the server explanation for a save conflict", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ detail: "El mazo cambió en otra ventana" }),
      }),
  );
  await expect(api("/decks/test")).rejects.toThrow(
    "El mazo cambió en otra ventana",
  );
});
