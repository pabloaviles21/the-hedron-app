import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Power } from "lucide-react";
import { api } from "../api";
import DeckDialog from "../decks/DeckDialog";

export type PowerState = "on" | "stopping" | "off" | "waiting";
type RuntimeStatus = {
  can_shutdown: boolean;
  stopping: boolean;
  shutdown_token: string | null;
};

export default function ShutdownButton({
  onState,
}: {
  onState: (state: PowerState) => void;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const runtime = useQuery({
    queryKey: ["runtime"],
    queryFn: () => api<RuntimeStatus>("/runtime/status"),
    retry: false,
  });
  async function shutdown() {
    if (busy) return;
    if (client.isMutating()) {
      setError("Espera a que termine la operación en curso.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const state = await api<RuntimeStatus>("/runtime/status");
      if (!state.can_shutdown || !state.shutdown_token)
        throw new Error(
          "Abre The Hedron desde su acceso directo para habilitar el apagado.",
        );
      await api("/runtime/shutdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: state.shutdown_token }),
      });
      onState("stopping");
      await client.cancelQueries();
      let failures = 0;
      for (let attempt = 0; attempt < 20; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        try {
          const response = await fetch("/api/health", {
            cache: "no-store",
            signal: AbortSignal.timeout(1500),
          });
          failures = response.ok ? 0 : failures + 1;
        } catch {
          failures++;
        }
        if (failures >= 2) {
          onState("off");
          return;
        }
      }
      onState("waiting");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="button shutdown-button"
        aria-label="Apagar The Hedron"
        title="Apagar The Hedron"
        disabled={runtime.isPending || runtime.data?.can_shutdown === false}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <Power size={17} aria-hidden="true" />
        <span>Apagar The Hedron</span>
      </button>
      {open && (
        <DeckDialog
          title="Apagar The Hedron"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <p>
            Se cerrará The Hedron y su proceso en segundo plano. Tus datos
            guardados se conservarán.
          </p>
          <p className="muted">
            Termina los cambios en otras pestañas antes de apagar. Si hay una
            operación en curso, tendrás que esperar a que termine.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button
              className="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void shutdown()}
            >
              {busy ? "Apagando…" : "Apagar"}
            </button>
          </div>
        </DeckDialog>
      )}
    </>
  );
}
