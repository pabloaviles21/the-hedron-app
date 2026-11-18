import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Minus,
  ShoppingBag,
  RefreshCw,
  Copy,
  Pencil,
  Trash2,
  Check,
} from "lucide-react";
import { api, date, labels, money } from "../api";
import DeckDialog from "../decks/DeckDialog";
import CardDetailModal from "../components/CardDetailModal";
import { CardImage } from "../components/CollectionCard";
import WantPicker from "./WantPicker";
import WantText from "./WantText";
import type { Want, WantItem } from "./types";
import "./wants.css";

export default function Wants() {
  const { id } = useParams();
  return id ? <Detail key={id} id={id} /> : <Library />;
}

function NameDialog({
  initial,
  onClose,
  onSave,
}: {
  initial?: Want;
  onClose: () => void;
  onSave: (name: string, notes: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name || ""),
    [notes, setNotes] = useState(initial?.notes || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <DeckDialog
      title={initial ? "Editar lista Wants" : "Nueva lista Wants"}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(name, notes);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Nombre de la lista
          <input
            autoFocus
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
            placeholder="Las cartas de mi próxima aventura"
          />
        </label>
        <label>
          Notas
          <textarea
            rows={3}
            maxLength={5000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={busy}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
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
          <button className="button primary" disabled={busy || !name.trim()}>
            {busy ? "Guardando…" : initial ? "Guardar lista" : "Crear lista"}
          </button>
        </div>
      </form>
    </DeckDialog>
  );
}

function Library() {
  const [source, setSource] = useState("all"),
    [creating, setCreating] = useState(false);
  const navigate = useNavigate(),
    client = useQueryClient();
  const query = useQuery({
    queryKey: ["wants", source],
    queryFn: () => api<{ items: Want[] }>("/wants?source=" + source),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">EL PRÓXIMO HALLAZGO</p>
          <h1>
            Wants<span className="title-dot">.</span>
          </h1>
          <p>Tus próximas cartas, de la idea a la colección.</p>
        </div>
        <button className="button primary" onClick={() => setCreating(true)}>
          <Plus size={17} />
          Nueva lista
        </button>
      </header>
      <div className="want-library-toolbar">
        <label>
          Mostrar listas
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="all">Todas</option>
            <option value="manual">Independientes</option>
            <option value="automatic">Faltantes de mazos</option>
          </select>
        </label>
        <p>
          Los faltantes de tus mazos aparecen automáticamente. Las básicas
          quedan excluidas.
        </p>
      </div>
      {query.isPending ? (
        <p className="loading">Abriendo tus listas…</p>
      ) : query.error ? (
        <div className="empty" role="alert">
          <p>{query.error.message}</p>
          <button className="button" onClick={() => query.refetch()}>
            Reintentar
          </button>
        </div>
      ) : query.data?.items.length ? (
        <div className="want-library-grid">
          {query.data.items.map((w) => (
            <Link className="want-tile" key={w.id} to={"/wants/" + w.id}>
              <div className="want-tile-art">
                {w.items.slice(0, 3).map((e, i) => (
                  <div
                    key={e.id}
                    style={{
                      transform: `rotate(${(i - 1) * 9}deg)`,
                      zIndex: i,
                    }}
                  >
                    <CardImage src={e.image} name={e.name} />
                  </div>
                ))}
                {!w.items.length && <ShoppingBag size={46} />}
              </div>
              <span className="want-source">
                {w.automatic ? "Faltantes de un mazo" : "Lista independiente"}
              </span>
              <h2>{w.name}</h2>
              <div className="want-tile-total">
                <strong>{money(w.total)}</strong>
                <span>
                  {w.empty
                    ? w.automatic
                      ? "Sin faltantes"
                      : "Lista vacía"
                    : `${w.copies} copias deseadas`}
                </span>
              </div>
              {w.partial && (
                <small>
                  Subtotal conocido · {w.unknown_copies} copias sin precio
                </small>
              )}
              <p>Actualizada: {date(w.updated_at)}</p>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty">
          <ShoppingBag size={42} />
          <h2>Un lugar para tus próximas cartas</h2>
          <p>
            Crea una lista independiente o añade cartas que no poseas a un mazo.
            Sus faltantes aparecerán aquí.
          </p>
          <button className="button primary" onClick={() => setCreating(true)}>
            Crear lista Wants
          </button>
        </div>
      )}
      {creating && (
        <NameDialog
          onClose={() => setCreating(false)}
          onSave={async (name, notes) => {
            const v = await api<Want>("/wants", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name, notes }),
            });
            client.invalidateQueries({ queryKey: ["wants"] });
            navigate("/wants/" + v.id);
          }}
        />
      )}
    </>
  );
}

function Detail({ id }: { id: string }) {
  const client = useQueryClient(),
    navigate = useNavigate();
  const query = useQuery({
    queryKey: ["want", id],
    queryFn: () => api<Want>("/wants/" + id),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const [adding, setAdding] = useState(false),
    [textMode, setTextMode] = useState<"import" | "export" | null>(null),
    [editing, setEditing] = useState(false),
    [deleting, setDeleting] = useState(false),
    [inspect, setInspect] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [drafts, setDrafts] = useState<Record<string, string>>({});
  function accept(v: Want) {
    client.setQueryData(["want", id], v);
    client.invalidateQueries({ queryKey: ["wants"] });
    setDrafts({});
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (query.isPending) return <p className="loading">Leyendo la lista…</p>;
  if (query.error || !query.data)
    return (
      <div className="empty" role="alert">
        <h2>No se pudo abrir la lista</h2>
        <p>{query.error?.message}</p>
        <Link className="button" to="/wants">
          Volver a Wants
        </Link>
      </div>
    );
  const want = query.data;
  async function quantity(e: WantItem, value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 1000) {
      setError("La cantidad debe ser un entero entre 1 y 1000.");
      return;
    }
    await run(async () =>
      accept(
        await api<Want>(`/wants/${id}/entries/${e.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: want.revision, quantity: value }),
        }),
      ),
    );
  }
  return (
    <>
      <header className="page-header want-detail-header">
        <div>
          <Link className="want-back" to="/wants">
            <ArrowLeft size={15} />
            Volver a Wants
          </Link>
          <p className="eyebrow">
            {want.automatic ? "FALTANTES DEL MAZO" : "TU LISTA DE COMPRA"}
          </p>
          <h1>{want.name}</h1>
        </div>
        <div className="want-actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => setTextMode("import")}
          >
            Importar texto
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={() => setTextMode("export")}
          >
            Exportar texto
          </button>
          <button
            className="button primary"
            disabled={busy}
            onClick={() => setAdding(true)}
          >
            <Plus size={15} />
            Añadir cartas
          </button>
          {!want.automatic && (
            <button
              className="button"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              <Pencil size={15} />
              Editar nombre
            </button>
          )}
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const v = await api<{
                  list: Want;
                  updated: number;
                  warning: string | null;
                }>(`/wants/${id}/refresh?revision=${want.revision}`, {
                  method: "POST",
                });
                accept(v.list);
                setNotice(
                  `${v.updated} impresiones actualizadas.${v.warning ? " " + v.warning : ""}`,
                );
              })
            }
          >
            <RefreshCw size={15} />
            Actualizar precios
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const v = await api<Want>(
                  `/wants/${id}/duplicate?revision=${want.revision}`,
                  { method: "POST" },
                );
                client.invalidateQueries({ queryKey: ["wants"] });
                navigate("/wants/" + v.id);
              })
            }
          >
            <Copy size={15} />
            {want.automatic ? "Crear copia independiente" : "Duplicar lista"}
          </button>
          {!want.automatic && (
            <button
              className="button"
              disabled={busy}
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={15} />
              Eliminar lista
            </button>
          )}
        </div>
      </header>
      {want.automatic && (
        <p className="want-auto-note">
          Esta lista se actualiza desde{" "}
          <Link to={"/decks/" + want.source_deck_id}>
            {want.source_deck_name}
          </Link>{" "}
          y tu colección. Incluye comandante, principal y sideboard; excluye
          básicas y maybeboard. También puedes añadir cartas manualmente o
          importar texto. Esas entradas se conservan hasta que las retires y se
          suman a los faltantes.
          {want.source_archived ? " El mazo está archivado." : ""}
        </p>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
          <button className="text-button" onClick={() => query.refetch()}>
            Recargar lista
          </button>
        </div>
      )}
      {busy && (
        <p className="muted" role="status">
          Procesando la operación…
        </p>
      )}
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      <section className="want-summary">
        <div>
          <span>{want.partial ? "Subtotal conocido" : "Total estimado"}</span>
          <strong>{money(want.total)}</strong>
        </div>
        <div>
          <span>Copias deseadas</span>
          <b>{want.copies}</b>
        </div>
        <div>
          <span>Impresiones</span>
          <b>{new Set(want.items.map((e) => e.printing_id || e.card_id)).size}</b>
        </div>
        {want.partial && (
          <div>
            <span>Copias sin precio</span>
            <b>{want.unknown_copies}</b>
          </div>
        )}
      </section>
      <p className="muted want-price-note">
        Referencias en euros de Scryfall para la impresión y acabado indicados,
        sin envío. Los precios se leen de la caché; «Actualizar precios» los
        consulta expresamente.
        {want.partial
          ? " El subtotal no incluye las copias sin precio conocido."
          : ""}
      </p>
      {want.notes && <p className="want-notes">{want.notes}</p>}
      {want.empty ? (
        <div className="empty">
          <ShoppingBag size={36} />
          <h2>
            {want.automatic
              ? "No quedan cartas por comprar"
              : "Tu lista está esperando su primera carta"}
          </h2>
          <p>
            {want.automatic
              ? "Ya posees las cartas necesarias, sin contar tierras básicas."
              : "Busca cartas del catálogo y elige la impresión que deseas."}
          </p>
          <button className="button primary" onClick={() => setAdding(true)}>
            Añadir cartas
          </button>
        </div>
      ) : (
        <div className="want-entries">
          <div className="want-row-heading">
            <span>Carta e impresión</span>
            <span>Cantidad</span>
            <span>Precio unitario</span>
            <span>Total</span>
            <span />
          </div>
          {want.items.map((e) => (
            <article className="want-entry" key={e.id}>
              <button
                className="want-open"
                onClick={() => setInspect(e.card_id)}
                aria-label={`Ver ${e.name}`}
              >
                <div>
                  <CardImage src={e.image} name={e.name} />
                </div>
                <span>
                  <b>{e.name}</b>
                  <small>
                    {e.set_name} · #{e.number} · {labels[e.finish] || e.finish}
                  </small>
                  <small>Precio: {date(e.price_updated_at)}</small>
                  {want.automatic && (
                    <small>
                      {e.automatic
                        ? "Faltante del mazo"
                        : "Añadida manualmente"}
                    </small>
                  )}
                </span>
              </button>
              {e.automatic ? (
                <span className="want-quantity">×{e.quantity}</span>
              ) : (
                <div className="want-quantity-controls">
                  <button
                    disabled={busy || e.quantity <= 1}
                    aria-label={`Reducir ${e.name}`}
                    onClick={() => quantity(e, e.quantity - 1)}
                  >
                    <Minus size={13} />
                  </button>
                  <input
                    aria-label={`Cantidad de ${e.name} ${e.id}`}
                    type="number"
                    min={1}
                    max={1000}
                    step={1}
                    value={drafts[e.id] ?? e.quantity}
                    disabled={busy}
                    onChange={(v) =>
                      setDrafts((old) => ({ ...old, [e.id]: v.target.value }))
                    }
                    onKeyDown={(v) => {
                      if (v.key === "Enter")
                        void quantity(e, Number(drafts[e.id] ?? e.quantity));
                    }}
                  />
                  <button
                    disabled={busy || e.quantity >= 1000}
                    aria-label={`Aumentar ${e.name}`}
                    onClick={() => quantity(e, e.quantity + 1)}
                  >
                    <Plus size={13} />
                  </button>
                  {drafts[e.id] !== undefined &&
                    drafts[e.id] !== String(e.quantity) && (
                      <button
                        title="Guardar cantidad"
                        aria-label={`Guardar cantidad de ${e.name}`}
                        disabled={busy}
                        onClick={() => quantity(e, Number(drafts[e.id]))}
                      >
                        <Check size={14} />
                      </button>
                    )}
                </div>
              )}
              <span className="want-unit-price">
                {money(e.unit_price)}
                <small>/ carta</small>
              </span>
              <strong className="want-line-total">{money(e.total)}</strong>
              {!e.automatic ? (
                <button
                  className="want-remove"
                  disabled={busy}
                  aria-label={`Retirar ${e.name}`}
                  onClick={() =>
                    run(async () =>
                      accept(
                        await api<Want>(
                          `/wants/${id}/entries/${e.id}?revision=${want.revision}`,
                          { method: "DELETE" },
                        ),
                      ),
                    )
                  }
                >
                  <Trash2 size={16} />
                </button>
              ) : (
                <span />
              )}
            </article>
          ))}
        </div>
      )}
      {adding && (
        <WantPicker
          want={want}
          onClose={() => setAdding(false)}
          onAdded={accept}
        />
      )}
      {textMode && (
        <WantText
          want={want}
          mode={textMode}
          onClose={() => setTextMode(null)}
          onSaved={accept}
        />
      )}
      {editing && (
        <NameDialog
          initial={want}
          onClose={() => setEditing(false)}
          onSave={async (name, notes) => {
            accept(
              await api<Want>("/wants/" + id, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, notes, revision: want.revision }),
              }),
            );
            setEditing(false);
          }}
        />
      )}
      {deleting && (
        <DeckDialog
          title="Eliminar lista Wants"
          onClose={() => {
            if (!busy) setDeleting(false);
          }}
        >
          <p>
            Se eliminará «{want.name}» y sus entradas. Tu colección y tus mazos
            se conservan.
          </p>
          <div className="dialog-actions">
            <button
              className="button"
              disabled={busy}
              onClick={() => setDeleting(false)}
            >
              Cancelar
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(`/wants/${id}?revision=${want.revision}`, {
                    method: "DELETE",
                  });
                  client.invalidateQueries({ queryKey: ["wants"] });
                  navigate("/wants");
                })
              }
            >
              Eliminar lista
            </button>
          </div>
        </DeckDialog>
      )}
      {inspect && (
        <CardDetailModal id={inspect} onClose={() => setInspect(null)} />
      )}
    </>
  );
}
