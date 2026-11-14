import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, labels } from "../api";
import type { CardDetail, Copy } from "../types";
import DeckDialog from "../decks/DeckDialog";

export default function RemoveCollectionCopies({
  card,
  copy,
  onClose,
  onRemoved,
}: {
  card: CardDetail;
  copy: Copy | null;
  onClose: () => void;
  onRemoved: (remaining: number) => void;
}) {
  const client = useQueryClient();
  const [quantity, setQuantity] = useState(1),
    [acknowledged, setAcknowledged] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const operation = useRef({ key: "", id: "" });
  const targets = copy ? [copy] : card.copies;
  const amount = copy
    ? quantity
    : targets.reduce((sum, c) => sum + c.quantity, 0);
  const affected = targets.filter(
    (c) =>
      c.quantity - (copy ? quantity : c.quantity) < (c.reserved_quantity || 0),
  );
  const decks = Array.from(
    new Map(
      affected.flatMap((c) => c.reserved_decks || []).map((d) => [d.id, d]),
    ).values(),
  );
  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !card.inventory_fingerprint) return;
    setBusy(true);
    setError("");
    const payload = {
      card_id: card.id,
      scope: copy ? "copy" : "card",
      item_id: copy?.id ?? null,
      quantity: copy ? quantity : null,
      expected_stock: card.inventory_fingerprint,
      allow_conflicts: acknowledged,
    };
    const key = JSON.stringify(payload);
    if (key !== operation.current.key)
      operation.current = { key, id: crypto.randomUUID() };
    try {
      const result = await api<{ remaining: number }>("/inventory/removals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, id: operation.current.id }),
      });
      await Promise.all(
        [
          "card",
          "collection",
          "stats",
          "favorites",
          "options",
          "decks",
          "deck",
          "deck-catalog",
          "deck-inventory",
          "deck-analysis",
          "wants",
          "want",
          "imports",
        ].map((k) => client.invalidateQueries({ queryKey: [k] })),
      );
      onRemoved(result.remaining);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DeckDialog
      title={copy ? "Retirar copias" : "Eliminar carta de la colección"}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={remove}>
        <h3 className="removal-card-name">{card.name}</h3>
        <p>
          {copy
            ? "Retira copias de este registro físico:"
            : `Se retirarán todas tus impresiones de esta carta: ${amount} copias en total.`}
        </p>
        <div className="removal-targets">
          {targets.map((c) => (
            <div key={c.id}>
              <b>
                {c.set_name} · #{c.number}
              </b>
              <small>
                {c.quantity} copias · {c.language} · {c.condition} ·{" "}
                {labels[c.finish] || c.finish} · {c.folder}
              </small>
            </div>
          ))}
        </div>
        {copy && (
          <label>
            Cantidad a retirar
            <input
              autoFocus
              type="number"
              min={1}
              max={copy.quantity}
              step={1}
              required
              value={quantity}
              disabled={busy}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
        )}
        {!!decks.length && (
          <div className="warning">
            <p>
              La retirada dejará reservas físicas en conflicto en estos mazos:
            </p>
            <ul>
              {decks.map((d) => (
                <li key={d.id}>{d.name}</li>
              ))}
            </ul>
            <p>
              Las listas y reservas se conservarán para que puedas revisarlas.
            </p>
            <label className="radio-row">
              <input
                type="checkbox"
                checked={acknowledged}
                disabled={busy}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
              Entiendo que estas reservas quedarán en conflicto
            </label>
          </div>
        )}
        <p className="muted">
          Se guardará una copia de seguridad y una entrada en el historial.
          Actualiza también ManaBox: si un CSV posterior incluye estas copias,
          podrá reincorporarlas.
        </p>
        {error && (
          <div className="error" role="alert">
            {error}
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={async () => {
                await client.refetchQueries({ queryKey: ["card", card.id] });
                onClose();
              }}
            >
              Recargar ficha
            </button>
          </div>
        )}
        <div className="dialog-actions">
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            className="button primary"
            disabled={
              busy ||
              !Number.isInteger(amount) ||
              amount < 1 ||
              (!!copy && amount > copy.quantity) ||
              (!!decks.length && !acknowledged)
            }
          >
            {busy
              ? "Retirando…"
              : copy
                ? "Confirmar retirada"
                : "Eliminar todas mis copias"}
          </button>
        </div>
      </form>
    </DeckDialog>
  );
}
