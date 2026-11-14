import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type PriceSyncStatus = {
  printings_cached: number;
  last_update: string | null;
  busy: boolean;
  running: boolean;
  total: number;
  processed: number;
  updated: number;
  started_at: string | null;
  finished_at: string | null;
  last_successful_refresh: string | null;
  last_refresh_error: string | null;
  automatic_refresh: boolean;
};

export function usePriceSync() {
  return useQuery({
    queryKey: ["scryfall"],
    queryFn: ({ signal }) =>
      api<PriceSyncStatus>("/scryfall/status", { signal }),
    refetchInterval: (query) => (query.state.data?.running ? 1000 : 30000),
  });
}
