import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { api } from "../api";
import { usePriceSync, type PriceSyncStatus } from "../priceSync";

export default function PriceRefreshNotice() {
  const client = useQueryClient();
  const { data } = usePriceSync();
  const completed = useRef<string | null>(null);
  useEffect(() => {
    // A second tab or React StrictMode may also ask; the server deduplicates jobs.
    void api<PriceSyncStatus>("/scryfall/refresh/start", { method: "POST" })
      .then(async (status) => {
        await client.cancelQueries({ queryKey: ["scryfall"] });
        client.setQueryData(["scryfall"], status);
      })
      .catch(() => {
        /* The normal status query reports connection failures. */
      });
  }, [client]);
  useEffect(() => {
    if (
      !data?.finished_at ||
      data.running ||
      completed.current === data.finished_at
    )
      return;
    completed.current = data.finished_at;
    if (data.updated > 0) {
      const keys = new Set([
        "collection",
        "card",
        "favorites",
        "stats",
        "wants",
        "want",
        "decks",
        "deck",
        "deck-analysis",
        "deck-catalog",
        "inventory-catalog",
      ]);
      void client.invalidateQueries({
        predicate: (query) => keys.has(String(query.queryKey[0])),
      });
    }
  }, [client, data]);
  if (!data?.running && !data?.last_refresh_error) return null;
  return (
    <div className="price-sync-notice" role="status" aria-live="polite">
      <RefreshCw size={15} aria-hidden="true" />
      <span>
        {data.running
          ? `Renovando precios · ${data.processed} / ${data.total} impresiones. Puedes seguir utilizando The Hedron.`
          : "La actualización de precios quedó incompleta. Los datos anteriores siguen disponibles."}
      </span>
      <Link to="/settings">Ver detalles</Link>
    </div>
  );
}
