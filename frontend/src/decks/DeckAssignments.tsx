import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, labels } from "../api";
import type { DeckDetail, PhysicalOption } from "./types";
import DeckDialog from "./DeckDialog";
import { CardImage } from "../components/CollectionCard";
export default function DeckAssignments({
  deck,
  onClose,
  onSaved,
}: {
  deck: DeckDetail;
  onClose: () => void;
  onSaved: (deck: DeckDetail) => void;
}) {
  const [values, setValues] = useState<Record<string, number>>(() =>
      Object.fromEntries(
        deck.allocations.map((a) => [a.entry_id + "|" + a.item_id, a.quantity]),
      ),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const client = useQueryClient(),
    options = useQuery({
      queryKey: ["deck-inventory", deck.id, deck.revision],
      queryFn: () => api<PhysicalOption[]>("/decks/" + deck.id + "/inventory"),
    });
  async function save(assemble: boolean, release = false) {
    setBusy(true);
    setError("");
    try {
      const allocations = release
        ? []
        : Object.entries(values)
            .filter(([, q]) => q > 0)
            .map(([key, quantity]) => {
              const [entry_id, item] = key.split("|");
              return { entry_id, item_id: Number(item), quantity };
            });
      const response = await api<DeckDetail>(
        "/decks/" + deck.id + "/allocations",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            revision: deck.revision,
            allocations,
            assemble,
          }),
        },
      );
      onSaved(response);
      client.invalidateQueries({ queryKey: ["decks"] });
      client.invalidateQueries({ queryKey: ["deck-catalog"] });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DeckDialog title="Elegir mis copias físicas" onClose={onClose}>
      <p className="muted">
        Reservar copias no cambia las cantidades de ManaBox. Solo podrás marcar
        el mazo como montado cuando todas las cartas estén asignadas.
      </p>
      {deck.physical_conflict && (
        <div className="warning">
          El inventario o la lista cambiaron. Las reservas anteriores se
          conservan para revisarlas. Libéralas si quieres empezar de nuevo.
        </div>
      )}
      {options.isPending ? (
        <div className="loading">Consultando tus impresiones…</div>
      ) : options.error ? (
        <p className="error">{options.error.message}</p>
      ) : (
        <div className="assignment-list">
          {deck.entries
            .filter((e) => e.zone !== "maybe")
            .map((entry) => (
              <section key={entry.id}>
                <h3>
                  {entry.name}
                  <small>
                    {entry.zone} · {entry.quantity} necesarias
                  </small>
                </h3>
                {options.data
                  ?.filter((option) => option.card_id === entry.card_id)
                  .map((option) => {
                    const key = entry.id + "|" + option.item_id;
                    return (
                      <label className="assignment-option" key={option.item_id}>
                        <span className="assignment-thumb">
                          <CardImage src={option.image} name={entry.name} />
                        </span>
                        <span>
                          <b>
                            {option.set_name} · #{option.number}
                          </b>
                          <small>
                            {option.language} · {option.condition} ·{" "}
                            {labels[option.finish] || option.finish} ·{" "}
                            {option.folder}
                          </small>
                          <small>
                            {option.free_for_deck} copias utilizables para este
                            mazo de {option.quantity} poseídas
                          </small>
                        </span>
                        <input
                          aria-label={`Asignar ${entry.name} ${option.item_id}`}
                          type="number"
                          min={0}
                          max={Math.min(entry.quantity, option.free_for_deck)}
                          value={values[key] || 0}
                          onChange={(e) =>
                            setValues((old) => ({
                              ...old,
                              [key]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                        />
                      </label>
                    );
                  })}
                {!options.data?.some((o) => o.card_id === entry.card_id) && (
                  <p className="muted">
                    No tienes copias disponibles de esta carta.
                  </p>
                )}
              </section>
            ))}
          {deck.allocations.some((a) => a.conflict) && (
            <details>
              <summary>Reservas que requieren revisión</summary>
              {deck.allocations
                .filter((a) => a.conflict)
                .map((a) => (
                  <p key={a.id}>
                    {a.name} · {a.quantity} reservadas · {a.folder} ·{" "}
                    {a.set_name}
                  </p>
                ))}
            </details>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions assignments-actions">
        <button
          className="text-button"
          disabled={busy}
          onClick={() => save(false, true)}
        >
          Liberar todas las reservas
        </button>
        <button className="button" disabled={busy} onClick={() => save(false)}>
          Guardar reservas parciales
        </button>
        <button
          className="button primary"
          disabled={busy}
          onClick={() => save(true)}
        >
          {busy ? "Guardando…" : "Marcar como montado"}
        </button>
      </div>
    </DeckDialog>
  );
}
