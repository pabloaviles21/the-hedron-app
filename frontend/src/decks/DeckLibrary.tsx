import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Archive,
  Copy,
  Pencil,
  Trash2,
  Layers3,
  ArrowUpRight,
} from "lucide-react";
import { api, date } from "../api";
import type { DeckDetail, Format } from "./types";
import { states } from "./types";
import DeckWizard from "./DeckWizard";
import DeckDialog from "./DeckDialog";
import HedronMark from "../components/HedronMark";
export default function DeckLibrary() {
  const [format, setFormat] = useState(""),
    [status, setStatus] = useState(""),
    [archived, setArchived] = useState(false),
    [sort, setSort] = useState("recent"),
    [wizard, setWizard] = useState(false),
    [confirm, setConfirm] = useState<{
      deck: DeckDetail;
      action: string;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const client = useQueryClient(),
    navigate = useNavigate();
  const formats = useQuery({
    queryKey: ["deck-formats"],
    queryFn: () => api<Format[]>("/decks/formats"),
  });
  const query = useQuery({
    queryKey: ["decks", format, status, archived, sort],
    queryFn: () =>
      api<{ items: DeckDetail[]; total: number }>(
        `/decks?${new URLSearchParams({ format, status, archived: String(archived), sort })}`,
      ),
  });
  async function act(deck: DeckDetail, action: string) {
    setBusy(true);
    setError("");
    try {
      if (action === "delete")
        await api(`/decks/${deck.id}?revision=${deck.revision}`, {
          method: "DELETE",
        });
      else {
        const response = await api<DeckDetail>(
          `/decks/${deck.id}/actions?revision=${deck.revision}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          },
        );
        if (action === "duplicate") navigate("/decks/" + response.id);
      }
      setConfirm(null);
      client.invalidateQueries({ queryKey: ["decks"] });
      client.invalidateQueries({ queryKey: ["wants"] });
      client.invalidateQueries({ queryKey: ["want"] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">IDEAS QUE TOMAN FORMA</p>
          <h1>
            Mis mazos<span className="title-dot">.</span>
          </h1>
          <p>De la primera chispa a las cien cartas sobre la mesa.</p>
        </div>
        <button className="button primary" onClick={() => setWizard(true)}>
          <Plus size={17} />
          Nuevo mazo
        </button>
      </header>
      <div className="deck-library-tools">
        <label>
          Formato
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="">Todos</option>
            {formats.data?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(states).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Orden
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">Modificación reciente</option>
            <option value="name">Nombre</option>
          </select>
        </label>
        <label className="radio-row">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
          />
          Ver archivados
        </label>
      </div>
      {query.isPending ? (
        <div className="loading">Abriendo el archivo de mazos…</div>
      ) : query.error ? (
        <p className="error" role="alert">
          {query.error.message}
        </p>
      ) : query.data?.items.length ? (
        <div className="deck-library-grid">
          {query.data.items.map((deck) => (
            <article className="deck-tile" key={deck.id}>
              <Link to={"/decks/" + deck.id} className="deck-cover">
                {deck.cover_image ? (
                  <img src={deck.cover_image} loading="lazy" alt={deck.name} />
                ) : (
                  <HedronMark />
                )}
                <span className="deck-cover-shade" />
                <span className={`deck-status ${deck.status}`}>
                  {states[deck.status]}
                </span>
                <div>
                  <small>
                    {formats.data?.find((f) => f.id === deck.format)?.name ||
                      deck.format}{" "}
                    · {deck.validation.identity.join(" · ") || "◇"}
                  </small>
                  <h2>{deck.name}</h2>
                </div>
                <ArrowUpRight className="deck-enter" size={19} />
              </Link>
              <div className="deck-tile-info">
                <div>
                  <span>
                    <Layers3 size={13} />
                    {deck.main_count} cartas principales
                  </span>
                  <b title="Las tierras básicas no cuentan como faltantes">
                    {deck.collection_complete
                      ? "Completo · 100%"
                      : `${deck.availability_percent}% completado`}
                  </b>
                </div>
                <div className="availability-track">
                  <span style={{ width: deck.availability_percent + "%" }} />
                </div>
                <p>{date(deck.updated_at)}</p>
                <div className="deck-tile-actions">
                  <Link
                    aria-label={`Renombrar ${deck.name}`}
                    to={"/decks/" + deck.id + "?rename=1"}
                  >
                    <Pencil size={15} />
                  </Link>
                  <button
                    aria-label={`Duplicar ${deck.name}`}
                    disabled={busy}
                    onClick={() => act(deck, "duplicate")}
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    aria-label={`${archived ? "Desarchivar" : "Archivar"} ${deck.name}`}
                    onClick={() =>
                      setConfirm({
                        deck,
                        action: archived ? "unarchive" : "archive",
                      })
                    }
                  >
                    <Archive size={15} />
                  </button>
                  <button
                    aria-label={`Eliminar ${deck.name}`}
                    onClick={() => setConfirm({ deck, action: "delete" })}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty">
          <HedronMark className="empty-deck-mark" />
          <h2>
            {archived
              ? "No hay mazos archivados"
              : "Toda historia empieza con una idea"}
          </h2>
          <p>
            Crea una lista, importa un mazo o empieza con las cartas de tu
            colección. Las copias solo se reservan cuando tú lo decides.
          </p>
          <button className="button primary" onClick={() => setWizard(true)}>
            Crear mi primer mazo
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {wizard && <DeckWizard onClose={() => setWizard(false)} />}{" "}
      {confirm && (
        <DeckDialog
          title={
            confirm.action === "delete"
              ? "Eliminar mazo"
              : confirm.action === "archive"
                ? "Archivar mazo"
                : "Recuperar mazo"
          }
          onClose={() => setConfirm(null)}
        >
          <p>
            {confirm.action === "delete"
              ? `Se eliminará «${confirm.deck.name}» y sus versiones. Tu inventario no cambiará.`
              : confirm.action === "archive"
                ? "El mazo se conservará en el archivo y se liberarán sus reservas físicas."
                : "El mazo volverá a la biblioteca como lista, sin reservar copias."}
          </p>
          <div className="dialog-actions">
            <button className="button" onClick={() => setConfirm(null)}>
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => act(confirm.deck, confirm.action)}
            >
              {busy ? "Guardando…" : "Confirmar"}
            </button>
          </div>
        </DeckDialog>
      )}
    </>
  );
}
