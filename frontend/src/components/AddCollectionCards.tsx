import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, labels } from "../api";
import type { FilterOptions } from "../types";
import DeckDialog from "../decks/DeckDialog";
import { CardImage } from "./CollectionCard";
import "./inventory.css";

interface PrintingChoice {
  id: string;
  name: string;
  image: string | null;
  set_name: string;
  set_code: string;
  number: string;
  language: string;
  finishes: string[];
}
export default function AddCollectionCards({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (message: string) => void;
}) {
  const client = useQueryClient();
  const [search, setSearch] = useState(""),
    [q, setQ] = useState(""),
    [online, setOnline] = useState(false),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<PrintingChoice | null>(null),
    [quantity, setQuantity] = useState(1),
    [language, setLanguage] = useState("en"),
    [condition, setCondition] = useState("near_mint"),
    [finish, setFinish] = useState("nonfoil"),
    [folder, setFolder] = useState("Sin carpeta"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const operation = useRef({ key: "", id: "" });
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);
  const options = useQuery({
    queryKey: ["options"],
    queryFn: () => api<FilterOptions>("/filters/options"),
  });
  const catalog = useQuery({
    queryKey: ["inventory-catalog", q, online, page],
    queryFn: () =>
      api<{
        items: PrintingChoice[];
        has_more: boolean;
        warning: string | null;
      }>(
        "/inventory/catalog?" +
          new URLSearchParams({
            q,
            online: String(online),
            page: String(page),
          }),
      ),
    enabled: q.length >= 2 && !selected,
  });
  function choose(printing: PrintingChoice) {
    setSelected(printing);
    setLanguage(printing.language);
    setFinish(printing.finishes[0] || "nonfoil");
    setError("");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    const payload = {
      printing_id: selected.id,
      quantity,
      language,
      condition,
      finish,
      folder,
    };
    const key = JSON.stringify(payload);
    if (operation.current.key !== key)
      operation.current = { key, id: crypto.randomUUID() };
    try {
      await api("/inventory/additions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, id: operation.current.id }),
      });
      for (const queryKey of [
        "collection",
        "stats",
        "options",
        "card",
        "deck-catalog",
        "decks",
        "deck-inventory",
        "favorites",
        "wants",
        "want",
      ])
        client.invalidateQueries({ queryKey: [queryKey] });
      onAdded(
        `${quantity} ${quantity === 1 ? "copia añadida" : "copias añadidas"} de ${selected.name}.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DeckDialog
      title="Añadir cartas a mi colección"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {!selected ? (
        <>
          <p className="muted">
            Busca la carta y elige la impresión exacta que tienes.
          </p>
          <label>
            Nombre de la carta
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nombre de la carta…"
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
          <p className="muted">
            La búsqueda local usa las impresiones guardadas. Activa Scryfall si
            falta tu carta o expansión.
          </p>
          {q.length < 2 ? (
            <p className="muted">Escribe al menos dos caracteres.</p>
          ) : catalog.isPending ? (
            <p className="loading">Buscando impresiones…</p>
          ) : catalog.error ? (
            <p className="error" role="alert">
              {catalog.error.message}
            </p>
          ) : (
            <>
              {catalog.data?.warning && (
                <p className="warning">
                  {catalog.data.warning} Se muestran las impresiones locales
                  disponibles.
                </p>
              )}
              <div className="inventory-printings">
                {catalog.data?.items.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    className="inventory-printing"
                    onClick={() => choose(p)}
                    aria-label={`Elegir ${p.name} ${p.set_code} ${p.number} ${p.language}`}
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
              {!catalog.data?.items.length && (
                <p className="muted">
                  No hay impresiones coincidentes. Prueba otro nombre o activa
                  Scryfall.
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
                  disabled={!catalog.data?.has_more}
                  onClick={() => setPage(page + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <form onSubmit={submit}>
          <div className="inventory-chosen">
            <div>
              <CardImage src={selected.image} name={selected.name} />
            </div>
            <section>
              <h3>{selected.name}</h3>
              <p>
                {selected.set_name} · {selected.set_code.toUpperCase()} · #
                {selected.number}
              </p>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                Cambiar impresión
              </button>
            </section>
          </div>
          <div className="inventory-fields">
            <label>
              Cantidad
              <input
                type="number"
                required
                min={1}
                max={1000}
                step={1}
                value={quantity}
                disabled={busy}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
            </label>
            <label>
              Idioma
              <select
                value={language}
                disabled={busy}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {Array.from(
                  new Set([
                    "en",
                    "es",
                    "fr",
                    "de",
                    "it",
                    "pt",
                    "ja",
                    "ko",
                    "ru",
                    "zhs",
                    "zht",
                    selected.language,
                  ]),
                ).map((l) => (
                  <option key={l} value={l}>
                    {(
                      {
                        en: "Inglés",
                        es: "Español",
                        fr: "Francés",
                        de: "Alemán",
                        it: "Italiano",
                        pt: "Portugués",
                        ja: "Japonés",
                        ko: "Coreano",
                        ru: "Ruso",
                        zhs: "Chino simplificado",
                        zht: "Chino tradicional",
                      } as Record<string, string>
                    )[l] || l}
                  </option>
                ))}
              </select>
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
            <label>
              Estado
              <input
                required
                maxLength={64}
                list="addition-conditions"
                value={condition}
                disabled={busy}
                onChange={(e) => setCondition(e.target.value)}
              />
              <datalist id="addition-conditions">
                {Array.from(
                  new Set([
                    "near_mint",
                    "excellent",
                    "good",
                    "light_played",
                    "played",
                    "poor",
                    ...(options.data?.conditions || []),
                  ]),
                ).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <label className="inventory-folder">
              Carpeta
              <input
                maxLength={150}
                list="addition-folders"
                value={folder}
                disabled={busy}
                onChange={(e) => setFolder(e.target.value)}
              />
              <datalist id="addition-folders">
                {options.data?.folders.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </label>
          </div>
          <p className="muted">
            Se sumarán al inventario local, sin reservarlas para ningún mazo. Se
            conservarán si no aparecen en una próxima importación de ManaBox. Si
            el mismo registro ya figura en el CSV, se usará su cantidad sin
            añadirlas otra vez.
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
              {busy ? "Añadiendo…" : "Añadir a mi colección"}
            </button>
          </div>
        </form>
      )}
    </DeckDialog>
  );
}
