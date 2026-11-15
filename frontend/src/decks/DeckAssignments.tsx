import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, labels } from "../api";
import type { DeckDetail, PhysicalOption } from "./types";
import DeckDialog from "./DeckDialog";
import { CardImage } from "../components/CollectionCard";
import { allocationPlan } from "./allocationPlan";
export default function DeckAssignments({
  deck,
  onClose,
  onSaved,
}: {
  deck: DeckDetail;
  onClose: () => void;
  onSaved: (deck: DeckDetail) => void;
}) {
  const [customValues, setValues] = useState<Record<string, number> | null>(
      null,
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const client = useQueryClient(),
    options = useQuery({
      queryKey: ["deck-inventory", deck.id, deck.revision],
      queryFn: () => api<PhysicalOption[]>("/decks/" + deck.id + "/inventory"),
      refetchOnWindowFocus: false,
    });
  const values = customValues ?? allocationPlan(deck, options.data || []);
  const shortages = deck.entries
    .filter((entry) => entry.zone !== "maybe" && !entry.is_basic)
    .map((entry) => ({
      ...entry,
      unassigned: Math.max(
        0,
        entry.quantity -
          Object.entries(values)
            .filter(([key]) => key.startsWith(entry.id + "|"))
            .reduce((total, [, quantity]) => total + quantity, 0),
      ),
    }))
    .filter((entry) => entry.unassigned > 0);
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
    <DeckDialog title="Montar el mazo" onClose={onClose}>
      <p className="muted">
        Elegimos las copias disponibles por ti, respetando tus reservas actuales
        y dando prioridad a la impresión elegida. Las tierras básicas no
        requieren reserva. Tu colección conserva sus cantidades.
      </p>
      {deck.physical_conflict && (
        <div className="warning">
          El inventario o la lista cambiaron. La propuesta vuelve a calcular las
          reservas disponibles; se aplicará cuando la guardes.
        </div>
      )}
      {options.isPending ? (
        <div className="loading">Consultando tus impresiones…</div>
      ) : options.error ? (
        <p className="error">{options.error.message}</p>
      ) : (
        <>
          {!deck.required ? (
            <p>Añade cartas a las zonas de juego antes de montar el mazo.</p>
          ) : shortages.length ? (
            <div className="warning">
              <p>Quedan cartas sin asignar. Puedes guardar el avance.</p>
              {shortages.map((entry) => (
                <p key={entry.id}>
                  {entry.name}: faltan {entry.unassigned} copias disponibles.
                  {entry.stock.assigned_other > 0 &&
                    ` Hay ${entry.stock.assigned_other} reservadas en otros mazos.`}
                </p>
              ))}
            </div>
          ) : (
            <p>
              Tienes las copias necesarias. Ya puedes marcar el mazo como
              montado.
            </p>
          )}
          <details>
            <summary>Revisar o cambiar las copias elegidas</summary>
            <div className="assignment-list">
              {deck.entries
                .filter((e) => e.zone !== "maybe")
                .map((entry) => (
                  <section key={entry.id}>
                    <h3>
                      {entry.name}
                      <small>
                        {entry.zone} · {entry.quantity} necesarias
                        {entry.is_basic && " · reserva opcional"}
                      </small>
                    </h3>
                    {options.data
                      ?.filter((option) => option.card_id === entry.card_id)
                      .map((option) => {
                        const key = entry.id + "|" + option.item_id;
                        return (
                          <label
                            className="assignment-option"
                            key={option.item_id}
                          >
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
                                {option.free_for_deck} copias utilizables para
                                este mazo de {option.quantity} poseídas
                              </small>
                            </span>
                            <input
                              aria-label={`Asignar ${entry.name} ${option.item_id}`}
                              type="number"
                              min={0}
                              max={Math.min(
                                entry.quantity,
                                option.free_for_deck,
                              )}
                              value={values[key] || 0}
                              onChange={(e) =>
                                setValues({
                                  ...values,
                                  [key]: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                            />
                          </label>
                        );
                      })}
                    {!options.data?.some(
                      (o) => o.card_id === entry.card_id,
                    ) && (
                      <p className="muted">
                        {entry.is_basic
                          ? "Tierra básica: puedes usarla sin registrarla en la colección."
                          : "No tienes copias disponibles de esta carta."}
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
          </details>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions assignments-actions">
        <button
          className="text-button"
          disabled={busy || options.isPending || !!options.error}
          onClick={() => save(false, true)}
        >
          Liberar todas las reservas
        </button>
        {shortages.length > 0 && options.data && (
          <button
            className="button"
            disabled={busy || !options.data}
            onClick={() => save(false)}
          >
            Guardar avance
          </button>
        )}
        <button
          className="button primary"
          disabled={
            busy || !options.data || shortages.length > 0 || !deck.required
          }
          onClick={() => save(true)}
        >
          {busy ? "Guardando…" : "Marcar como montado"}
        </button>
      </div>
    </DeckDialog>
  );
}
