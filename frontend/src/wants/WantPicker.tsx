import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, labels, money } from "../api";
import DeckDialog from "../decks/DeckDialog";
import { CardImage } from "../components/CollectionCard";
import type { Want } from "./types";
import "../components/inventory.css";

interface Choice {
  id: string;
  name: string;
  image: string | null;
  set_name: string;
  set_code: string;
  number: string;
  language: string;
  finishes: string[];
  prices: Record<string, string | null>;
}
export default function WantPicker({
  want,
  onClose,
  onAdded,
}: {
  want: Want;
  onClose: () => void;
  onAdded: (v: Want) => void;
}) {
  const [search, setSearch] = useState(""),
    [q, setQ] = useState(""),
    [online, setOnline] = useState(false),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<Choice | null>(null),
    [quantity, setQuantity] = useState(1),
    [finish, setFinish] = useState("nonfoil"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery({
    queryKey: ["inventory-catalog", q, online, page],
    queryFn: () =>
      api<{ items: Choice[]; has_more: boolean; warning: string | null }>(
        "/inventory/catalog?" +
          new URLSearchParams({
            q,
            online: String(online),
            page: String(page),
          }),
      ),
    enabled: q.length >= 2 && !selected,
  });
  function choose(p: Choice) {
    setSelected(p);
    setFinish(p.finishes.includes("nonfoil") ? "nonfoil" : p.finishes[0]);
    setError("");
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const v = await api<Want>(`/wants/${want.id}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision: want.revision,
          printing_id: selected.id,
          quantity,
          finish,
        }),
      });
      onAdded(v);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const raw =
    selected?.prices?.[
      finish === "foil"
        ? "eur_foil"
        : finish === "etched"
          ? "eur_etched"
          : "eur"
    ];
  const numeric = raw == null || raw.trim() === "" ? NaN : Number(raw);
  const unit = Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
  return (
    <DeckDialog
      title="Añadir cartas a Wants"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {!selected ? (
        <>
          <p className="muted">
            Elige una impresión para estimar su precio. Añadirla a Wants no
            modifica tu colección.
          </p>
          <label>
            Buscar carta
            <input
              autoFocus
              placeholder="Nombre de la carta…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="radio-row">
            <input
              type="checkbox"
              checked={online}
              onChange={(e) => {
                setOnline(e.target.checked);
                setPage(1);
              }}
            />
            Buscar también en Scryfall
          </label>
          {q.length < 2 ? (
            <p className="muted">
              Escribe al menos dos caracteres. Sin Scryfall se usan las
              impresiones guardadas.
            </p>
          ) : query.isPending ? (
            <p className="loading">Buscando impresiones…</p>
          ) : query.error ? (
            <p className="error" role="alert">
              {query.error.message}
            </p>
          ) : (
            <>
              {query.data?.warning && (
                <p className="warning">
                  {query.data.warning} Se conservan los resultados locales.
                </p>
              )}
              <div className="inventory-printings">
                {query.data?.items.map((p) => (
                  <button
                    type="button"
                    className="inventory-printing"
                    key={p.id}
                    aria-label={`Elegir ${p.name} ${p.set_code} ${p.number} ${p.language}`}
                    onClick={() => choose(p)}
                  >
                    <CardImage src={p.image} name={p.name} />
                    <b>{p.name}</b>
                    <span>
                      {p.set_name} · #{p.number}
                    </span>
                    <small>{p.language.toUpperCase()}</small>
                  </button>
                ))}
              </div>
              {!query.data?.items.length && (
                <p className="muted">
                  No hay resultados. Prueba otro nombre o activa Scryfall.
                </p>
              )}
              <div className="pagination">
                <button
                  className="button"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Anterior
                </button>
                <span>Página {page}</span>
                <button
                  className="button"
                  disabled={!query.data?.has_more}
                  onClick={() => setPage(page + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <form onSubmit={add}>
          <div className="inventory-chosen">
            <div>
              <CardImage src={selected.image} name={selected.name} />
            </div>
            <section>
              <h3>{selected.name}</h3>
              <p>
                {selected.set_name} · #{selected.number}
              </p>
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                Cambiar impresión
              </button>
            </section>
          </div>
          <div className="inventory-fields">
            <label>
              Cantidad deseada
              <input
                type="number"
                min={1}
                max={1000}
                step={1}
                required
                value={quantity}
                disabled={busy}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
            </label>
            <label>
              Acabado
              <select
                value={finish}
                disabled={busy}
                onChange={(e) => setFinish(e.target.value)}
              >
                {selected.finishes.map((f) => (
                  <option key={f} value={f}>
                    {labels[f] || f}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="want-picker-price">
            {money(unit)} / carta ·{" "}
            {money(unit === null ? null : unit * quantity)} en total
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={
                busy ||
                !Number.isInteger(quantity) ||
                quantity < 1 ||
                quantity > 1000
              }
            >
              {busy ? "Añadiendo…" : "Añadir a Wants"}
            </button>
          </div>
        </form>
      )}
    </DeckDialog>
  );
}
