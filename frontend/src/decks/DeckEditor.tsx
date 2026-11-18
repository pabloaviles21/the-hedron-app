import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Plus,
  Minus,
  X,
  Eye,
  Undo2,
  Redo2,
  Columns2,
  Rows2,
  SlidersHorizontal,
  Search,
  Download,
  Bookmark,
  Save,
  GripHorizontal,
} from "lucide-react";
import { api, money } from "../api";
import type { FilterOptions } from "../types";
import { CardImage } from "../components/CollectionCard";
import CardDetailModal from "../components/CardDetailModal";
import Filters from "../components/Filters";
import { useDeckEditor } from "./useDeckEditor";
import { commanderCanAdd } from "./catalogRules";
import { replacementTarget, swapCards } from "./swapCards";
import {
  zones,
  states,
  type DeckCard,
  type DeckDetail,
  type EntryInput,
  type Format,
  type Zone,
} from "./types";
import DeckAnalysis from "./DeckAnalysis";
import DeckAssignments from "./DeckAssignments";

const typeLabels: Record<string, string> = {
  Creature: "Criaturas",
  Artifact: "Artefactos",
  Enchantment: "Encantamientos",
  Instant: "Instantáneos",
  Sorcery: "Conjuros",
  Land: "Tierras",
  Planeswalker: "Planeswalkers",
  Battle: "Batallas",
  Other: "Otros",
};
function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem("hedron.deck." + key) || fallback;
  } catch {
    return fallback;
  }
}
function persist(key: string, value: string) {
  try {
    localStorage.setItem("hedron.deck." + key, value);
  } catch {
    /* Per-deck preferences still persist in SQLite. */
  }
}
export default function DeckEditorRoute() {
  const { id } = useParams();
  return <Editor key={id} id={id!} />;
}

function Editor({ id }: { id: string }) {
  const model = useDeckEditor(id),
    navigate = useNavigate(),
    client = useQueryClient(),
    [url] = useSearchParams();
  const [source, setSource] = useState("collection"),
    [online, setOnline] = useState(false),
    [search, setSearch] = useState(""),
    [filters, setFilters] = useState(new URLSearchParams()),
    [page, setPage] = useState(1),
    [legal, setLegal] = useState(false),
    [available, setAvailable] = useState(false),
    [notIncluded, setNotIncluded] = useState(false),
    [showFilters, setShowFilters] = useState(false);
  const [layout, setLayout] = useState(preference("layout", "horizontal")),
    [grouping, setGrouping] = useState(preference("grouping", "mana")),
    [split, setSplit] = useState(55),
    [zone, setZone] = useState<Zone>("main"),
    [tab, setTab] = useState("editor"),
    [inspect, setInspect] = useState<string | null>(null),
    [assign, setAssign] = useState(false),
    [versionsOpen, setVersionsOpen] = useState(false),
    [extraError, setExtraError] = useState(""),
    [swapQuantities, setSwapQuantities] = useState<Record<string, number>>({}),
    [busy, setBusy] = useState(false),
    [hover, setHover] = useState<{
      card: DeckCard;
      x: number;
      y: number;
    } | null>(null);
  const info = useRef<Record<string, DeckCard>>({}),
    catalogScroll = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    dragging = useRef(false),
    hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    initialized = useRef(false);
  const formats = useQuery({
    queryKey: ["deck-formats"],
    queryFn: () => api<Format[]>("/decks/formats"),
  });
  const options = useQuery({
    queryKey: ["options"],
    queryFn: () => api<FilterOptions>("/filters/options"),
  });
  const versions = useQuery({
    queryKey: ["deck-versions", id],
    queryFn: () =>
      api<{ id: string; name: string; date: string }[]>(
        "/decks/" + id + "/versions",
      ),
    enabled: versionsOpen,
  });
  useEffect(() => {
    if (model.remote && !initialized.current) {
      initialized.current = true;
      setLayout(
        String(
          model.remote.settings.layout || preference("layout", "horizontal"),
        ),
      );
      setGrouping(
        String(
          model.remote.settings.grouping || preference("grouping", "mana"),
        ),
      );
      setSplit(Number(model.remote.settings.split) || 55);
    }
  }, [model.remote]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((old) => {
        const next = new URLSearchParams(old);
        if (search) next.set("q", search);
        else next.delete("q");
        return next;
      });
      setPage(1);
    }, 450);
    return () => clearTimeout(timer);
  }, [search]);
  const updateFilter = useCallback((key: string, value: string) => {
    setFilters((old) => {
      const next = new URLSearchParams(old);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
    setPage(1);
  }, []);
  const closeFilters = useCallback(() => setShowFilters(false), []);
  const isCommander = model.draft?.format === "commander";
  const commanderEntries =
    model.draft?.entries.filter((e) => e.zone === "commander") || [];
  const needsCommander = isCommander && commanderEntries.length === 0;
  const targetZone: Zone = needsCommander ? "commander" : zone;
  const commanderKey = JSON.stringify(
    commanderEntries.map((e) => [e.card_id, e.quantity]),
  );
  const savedCommanderKey = JSON.stringify(
    (model.remote?.entries || [])
      .filter((e) => e.zone === "commander")
      .map((e) => [e.card_id, e.quantity]),
  );
  const commanderPending =
    isCommander &&
    (commanderKey !== savedCommanderKey ||
      model.remote?.format !== model.draft?.format);
  useEffect(() => {
    if (needsCommander) setZone("commander");
  }, [needsCommander]);
  const queryString = useMemo(() => {
    const p = new URLSearchParams(filters);
    p.set("page", String(page));
    p.set("page_size", "36");
    p.set("source", source);
    p.set(
      "online",
      String(source === "catalog" && online && search.trim().length >= 2),
    );
    p.set("legal", String(isCommander || legal));
    p.set("compatible", String(isCommander));
    p.set("zone", targetZone);
    p.set("guided", "true");
    p.set("available", String(source === "collection" && available));
    p.set("not_included", String(!isCommander && notIncluded));
    return p.toString();
  }, [
    filters,
    page,
    source,
    online,
    search,
    legal,
    available,
    notIncluded,
    isCommander,
    targetZone,
  ]);
  const catalog = useQuery({
    // Saving a main-deck entry refreshes this query without replacing its DOM.
    // A different commander still creates a genuinely different search.
    queryKey: [
      "deck-catalog",
      id,
      queryString,
      isCommander ? savedCommanderKey : "",
    ],
    queryFn: ({ signal }) =>
      api<{
        items: DeckCard[];
        total: number;
        has_more: boolean;
        warning: string | null;
        cached: boolean;
      }>("/decks/" + id + "/catalog?" + queryString, { signal }),
    enabled: !!model.remote && !commanderPending,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (catalogScroll.current) catalogScroll.current.scrollTop = 0;
  }, [queryString, savedCommanderKey]);
  const catalogCards = (catalog.data?.items || []).filter(
    (card) =>
      !isCommander ||
      commanderCanAdd(card, model.draft?.entries || [], targetZone),
  );
  if (model.remote)
    for (const entry of model.remote.entries)
      info.current[entry.card_id] = entry;
  if (catalog.data)
    for (const card of catalog.data.items) info.current[card.card_id] = card;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) model.redo();
        else model.undo();
      } else if (e.key.toLowerCase() === "y") {
        e.preventDefault();
        model.redo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [model.undo, model.redo]);
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setHover(null);
  }, [tab, layout, assign, inspect, showFilters, zone, grouping, catalog.data]);
  useEffect(() => {
    const clear = () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
      setHover(null);
    };
    window.addEventListener("scroll", clear, true);
    return () => window.removeEventListener("scroll", clear, true);
  }, []);
  function inspectCard(card: string) {
    unpreview();
    setInspect(card);
  }
  function preview(card: DeckCard, e: React.MouseEvent<HTMLElement>) {
    if (!window.matchMedia("(hover:hover)").matches) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(
      () =>
        setHover({
          card,
          x: Math.max(8, Math.min(window.innerWidth - 242, box.right + 14)),
          y: Math.max(12, Math.min(window.innerHeight - 350, box.top)),
        }),
      260,
    );
  }
  function unpreview() {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setHover(null);
  }
  function add(card: DeckCard) {
    if (commanderPending) return;
    info.current[card.card_id] = card;
    model.edit((d) => {
      if (
        d.format === "commander" &&
        !commanderCanAdd(card, d.entries, targetZone)
      )
        return d;
      const found = d.entries.find(
        (e) => e.card_id === card.card_id && e.zone === targetZone,
      );
      return {
        ...d,
        entries: found
          ? d.entries.map((e) =>
              e === found
                ? { ...e, quantity: Math.min(1000, e.quantity + 1) }
                : e,
            )
          : [
              ...d.entries,
              {
                card_id: card.card_id,
                zone: targetZone,
                quantity: 1,
                printing_id: card.printing_id,
                category: "",
              },
            ],
      };
    });
    if (isCommander && targetZone === "commander") setZone("main");
  }
  function change(entry: EntryInput, amount: number) {
    model.edit((d) => ({
      ...d,
      entries: d.entries.flatMap((e) =>
        e === entry
          ? e.quantity + amount > 0
            ? [{ ...e, quantity: Math.min(1000, e.quantity + amount) }]
            : []
          : [e],
      ),
    }));
  }
  function move(entry: EntryInput, to: Zone) {
    model.edit((d) => {
      const target = d.entries.find(
        (e) => e.card_id === entry.card_id && e.zone === to,
      );
      return {
        ...d,
        entries: d.entries
          .filter((e) => e !== entry)
          .map((e) =>
            e === target
              ? { ...e, quantity: Math.min(1000, e.quantity + entry.quantity) }
              : e,
          )
          .concat(target ? [] : [{ ...entry, zone: to }]),
      };
    });
  }
  function pref(key: string, value: string | number) {
    if (key === "layout") setLayout(String(value));
    if (key === "grouping") setGrouping(String(value));
    persist(key, String(value));
    model.edit(
      (d) => ({ ...d, settings: { ...d.settings, [key]: value } }),
      false,
    );
  }
  async function operation(fn: (deck: DeckDetail) => Promise<void>) {
    setBusy(true);
    setExtraError("");
    try {
      const fresh = await model.flush();
      if (fresh) await fn(fresh);
    } catch (e) {
      setExtraError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download(style: string) {
    await operation(async () => {
      const response = await fetch(`/api/decks/${id}/export?style=${style}`);
      if (!response.ok) {
        const value = await response.json();
        throw new Error(value.detail);
      }
      const blob = await response.blob(),
        link = document.createElement("a"),
        object = URL.createObjectURL(blob);
      link.href = object;
      link.download = (model.draft?.name || "mazo") + ".txt";
      link.click();
      URL.revokeObjectURL(object);
    });
  }
  function resized(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging.current || !stage.current) return;
    const box = stage.current.getBoundingClientRect();
    setSplit(
      Math.min(75, Math.max(25, ((e.clientY - box.top) / box.height) * 100)),
    );
  }
  if (model.query.isPending || (!model.draft && !model.query.error))
    return <div className="loading">Desplegando el tapete…</div>;
  if (!model.draft || !model.remote)
    return (
      <div className="empty" role="alert">
        <h2>No se pudo abrir el mazo</h2>
        <p>{model.query.error?.message}</p>
        <button className="button" onClick={() => navigate("/decks")}>
          Volver a mis mazos
        </button>
      </div>
    );
  const d = model.draft,
    remote = model.remote,
    rules = formats.data?.find((f) => f.id === d.format),
    zoneOptions = (Object.keys(zones) as Zone[])
      .filter(
        (z) =>
          z !== "commander" ||
          rules?.commanders ||
          d.entries.some((e) => e.zone === "commander"),
      )
      .filter(
        (z) =>
          z !== "side" ||
          rules?.sideboard !== 0 ||
          d.entries.some((e) => e.zone === "side"),
      );
  const entries = d.entries.filter((e) => e.zone === targetZone),
    groups: Record<string, EntryInput[]> = {};
  if (grouping === "mana" && layout === "horizontal")
    for (const name of ["0", "1", "2", "3", "4", "5", "6", "7+"])
      groups[name] = [];
  for (const entry of entries) {
    const card = info.current[entry.card_id];
    const group =
      grouping === "mana"
        ? card?.cmc >= 7
          ? "7+"
          : String(Math.floor(card?.cmc || 0))
        : grouping === "type"
          ? typeLabels[card?.primary_type] || card?.primary_type || "Otros"
          : entry.category || "Sin categoría";
    (groups[group] ||= []).push(entry);
  }
  return (
    <div className="deck-editor">
      <header className="deck-editor-header">
        <button
          className="editor-back"
          aria-label="Volver a mis mazos"
          disabled={busy}
          onClick={() => operation(async () => navigate("/decks"))}
        >
          <ArrowLeft size={19} />
        </button>
        <div>
          <p className="eyebrow">EL TAPETE · TU PRÓXIMA HISTORIA</p>
          <input
            className="deck-name-input"
            aria-label="Nombre del mazo"
            value={d.name}
            maxLength={120}
            autoFocus={url.get("rename") === "1"}
            onChange={(e) =>
              model.edit((old) => ({ ...old, name: e.target.value }))
            }
          />
        </div>
        <div className="deck-save-state" role="status">
          <i className={model.status} />
          {model.status === "saving"
            ? "Guardando…"
            : model.status === "pending"
              ? "Cambios pendientes"
              : model.status === "error"
                ? "No guardado"
                : "Guardado"}
          <span className={`deck-status ${remote.status}`}>
            {states[remote.status]}
          </span>
        </div>
      </header>
      <div className="deck-editor-actions">
        {remote.want_list_id && (
          <Link
            className="button"
            to={"/wants/" + remote.want_list_id}
            onClick={(e) => {
              e.preventDefault();
              void operation(async () =>
                navigate("/wants/" + remote.want_list_id),
              );
            }}
          >
            Ver Wants del mazo
          </Link>
        )}
        <label>
          Formato
          <select
            value={d.format}
            onChange={(e) =>
              model.edit((old) => ({ ...old, format: e.target.value }))
            }
          >
            {formats.data?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Construcción
          <select
            value={d.status}
            onChange={(e) =>
              model.edit((old) => ({
                ...old,
                status: e.target.value as typeof d.status,
              }))
            }
          >
            <option value="draft">Borrador</option>
            <option value="building">En construcción</option>
            {d.status === "assembled" && (
              <option value="assembled">Montado</option>
            )}
          </select>
        </label>
        <div className="history-actions">
          <button
            title="Deshacer (Ctrl+Z)"
            aria-label="Deshacer"
            disabled={!model.canUndo}
            onClick={model.undo}
          >
            <Undo2 size={16} />
          </button>
          <button
            title="Rehacer (Ctrl+Y)"
            aria-label="Rehacer"
            disabled={!model.canRedo}
            onClick={model.redo}
          >
            <Redo2 size={16} />
          </button>
        </div>
        <button
          className="button"
          disabled={busy}
          onClick={() => operation(async () => setAssign(true))}
        >
          {d.status === "assembled" ? "Revisar montaje" : "Montar mazo"}
        </button>
        <details className="deck-export">
          <summary>
            <Download size={15} />
            Exportar
          </summary>
          <button onClick={() => download("generic")}>
            Texto genérico · todas las zonas
          </button>
          <button onClick={() => download("arena")}>
            Estilo Arena · sin maybeboard
          </button>
          <small>No garantiza que las cartas existan en Arena.</small>
        </details>
        <button
          className="button"
          disabled={busy}
          onClick={() =>
            operation(async (deck) => {
              await api("/decks/" + id + "/versions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  revision: deck.revision,
                  name: "Instantánea " + new Date().toLocaleString("es-ES"),
                }),
              });
              client.invalidateQueries({ queryKey: ["deck-versions", id] });
              setVersionsOpen(true);
            })
          }
        >
          <Bookmark size={14} />
          Instantánea
        </button>
      </div>
      {(model.error || extraError) && (
        <div role="alert" className="error">
          {model.error || extraError}
          <button
            className="button"
            onClick={() => void model.flush().catch(() => {})}
          >
            Reintentar guardado
          </button>
          <button
            className="text-button"
            onClick={() => {
              if (
                window.confirm(
                  "¿Descartar los cambios pendientes y recargar la versión guardada?",
                )
              )
                void api<DeckDetail>("/decks/" + id).then(model.replace);
            }}
          >
            Recargar versión guardada
          </button>
        </div>
      )}
      {remote.physical_conflict && (
        <p className="warning">
          Hay asignaciones que ya no coinciden con tu inventario o con la lista.
          El mazo requiere revisión; las reservas se han conservado.
        </p>
      )}
      <div className="deck-editor-tabs">
        <button
          className={tab === "editor" ? "selected" : ""}
          onClick={() => setTab("editor")}
        >
          Constructor
        </button>
        <button
          className={tab === "analysis" ? "selected" : ""}
          onClick={() => operation(async () => setTab("analysis"))}
        >
          Análisis{" "}
          <span>
            {remote.validation.errors.length
              ? remote.validation.errors.length + " avisos"
              : ""}
          </span>
        </button>
        <span className="editor-count">
          {d.entries
            .filter((e) => e.zone === "main" || e.zone === "commander")
            .reduce((sum, e) => sum + e.quantity, 0)}{" "}
          cartas ·{" "}
          {remote.collection_complete
            ? "Completo"
            : `${remote.analysis.missing} faltantes`}
        </span>
        <div className="layout-switch">
          <button
            aria-label="Editor horizontal"
            aria-pressed={layout === "horizontal"}
            onClick={() => pref("layout", "horizontal")}
          >
            <Rows2 size={17} />
          </button>
          <button
            aria-label="Editor vertical"
            aria-pressed={layout === "vertical"}
            onClick={() => pref("layout", "vertical")}
          >
            <Columns2 size={17} />
          </button>
        </div>
      </div>
      {tab === "analysis" ? (
        <DeckAnalysis deck={remote} onInspect={inspectCard} />
      ) : (
        <div
          className={`deck-workspace ${layout}`}
          ref={stage}
          style={
            {
              "--catalog-share": split + "fr",
              "--board-share": 100 - split + "fr",
            } as CSSProperties
          }
        >
          <section className="deck-catalog-panel">
            <header>
              <div className="search-field">
                <Search size={16} />
                <input
                  aria-label="Buscar cartas para el mazo"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    source === "collection"
                      ? "Buscar en mi colección…"
                      : "Nombre o sintaxis de Scryfall…"
                  }
                />
              </div>
              <select
                aria-label="Fuente de cartas"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setPage(1);
                }}
              >
                <option value="collection">Mi colección</option>
                <option value="catalog">Catálogo de Magic</option>
              </select>
              <button
                className="button"
                aria-label="Filtros del catálogo"
                onClick={() => setShowFilters(true)}
              >
                <SlidersHorizontal size={15} />
              </button>
            </header>
            <div className="deck-catalog-flags">
              {[
                ...(!isCommander && model.draft?.format !== "custom"
                  ? [[legal, setLegal, "Legales en el formato"]]
                  : []),
                ...(source === "collection"
                  ? [[available, setAvailable, "Solo disponibles"]]
                  : []),
                ...(!isCommander
                  ? [[notIncluded, setNotIncluded, "No incluidas"]]
                  : []),
              ].map(([value, setter, label]) => (
                <label className="radio-row" key={String(label)}>
                  <input
                    type="checkbox"
                    checked={value as boolean}
                    onChange={(e) => {
                      (setter as (value: boolean) => void)(e.target.checked);
                      setPage(1);
                    }}
                  />
                  {label as string}
                </label>
              ))}
              {source === "catalog" && (
                <label className="radio-row">
                  <input
                    type="checkbox"
                    checked={online}
                    onChange={(e) => {
                      setOnline(e.target.checked);
                      setPage(1);
                    }}
                  />
                  Consultar también Scryfall (requiere conexión)
                </label>
              )}
            </div>
            {isCommander && (
              <p className="commander-guide">
                {needsCommander
                  ? "Primero elige tu comandante. Solo se muestran cartas que pueden liderar el mazo."
                  : targetZone === "commander"
                    ? "Elige un segundo comandante compatible, si las reglas de tu comandante lo permiten."
                    : "Solo se muestran cartas legales de la identidad de tu comandante. Las cartas incluidas se ocultan al alcanzar su límite de copias; las básicas siguen disponibles."}
              </p>
            )}
            {source === "catalog" && (
              <p className="catalog-hint">
                Se muestran metadatos locales. Activa Scryfall y escribe al
                menos dos caracteres para explorar cartas nuevas. No se añaden
                al inventario.
              </p>
            )}
            {catalog.error && catalog.data && (
              <p className="warning" role="status">
                No se pudo renovar el catálogo. Se mantienen las cartas
                disponibles. {catalog.error.message}
              </p>
            )}
            {model.query.error && (
              <p className="warning" role="status">
                No se pudo refrescar el mazo. Tu borrador sigue disponible.{" "}
                {model.query.error.message}
              </p>
            )}
            {catalog.data?.warning && (
              <p className="warning">
                {catalog.data.warning} Se conservan los resultados locales
                disponibles.
              </p>
            )}
            <div
              className="deck-catalog-results"
              ref={catalogScroll}
              aria-busy={catalog.isFetching}
            >
              {catalog.isPending || commanderPending ? (
                <div className="loading">Buscando cartas…</div>
              ) : catalog.error && !catalog.data ? (
                <p className="error" role="alert">
                  {catalog.error.message}
                </p>
              ) : catalogCards.length ? (
                <div className="deck-catalog-grid">
                  {catalogCards.map((card) => (
                    <article
                      className="catalog-tile"
                      key={card.card_id}
                      onMouseEnter={(e) => preview(card, e)}
                      onMouseLeave={unpreview}
                    >
                      <button
                        className="catalog-add"
                        aria-label={`Añadir ${card.name}`}
                        onClick={() => add(card)}
                      >
                        <CardImage src={card.image} name={card.name} />
                        <span className="add-glyph">
                          <Plus size={16} />
                        </span>
                        <h3>{card.name}</h3>
                      </button>
                      <div className="catalog-stock">
                        <span>
                          {card.is_basic
                            ? "Tierra básica · sin límite de inventario"
                            : card.stock.owned
                              ? `${card.stock.owned} tuyas · ${card.stock.free} libres`
                              : "Sin inventario"}
                        </span>
                        <button
                          aria-label={`Ficha de ${card.name}`}
                          onClick={() => inspectCard(card.card_id)}
                        >
                          <Eye size={13} />
                        </button>
                      </div>
                      {card.stock.assigned_other > 0 && (
                        <small>
                          {card.stock.assigned_other} en otros mazos
                        </small>
                      )}
                      <small>{money(card.price)}</small>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="catalog-empty">
                  {isCommander
                    ? needsCommander
                      ? "No hay comandantes con estos filtros. Prueba el Catálogo de Magic o cambia la búsqueda."
                      : targetZone === "commander"
                        ? "No hay un segundo comandante compatible con esta selección."
                        : "No hay cartas legales de esta identidad con los filtros actuales. Cambia la búsqueda o la fuente de cartas."
                    : "No hay cartas con estos filtros. Cambia la búsqueda, los filtros o la fuente de cartas."}
                </div>
              )}
            </div>
            <footer>
              <span>
                {catalog.data?.total ?? 0} resultados{" "}
                {source === "catalog" && online ? "en esta página" : ""}
              </span>
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Anterior
              </button>
              <span>{page}</span>
              <button
                disabled={!catalog.data?.has_more}
                onClick={() => setPage((p) => p + 1)}
              >
                Siguiente
              </button>
            </footer>
          </section>
          <div
            className="deck-splitter"
            role="separator"
            aria-label="Repartir altura entre catálogo y mazo"
            aria-orientation="horizontal"
            aria-valuenow={Math.round(split)}
            aria-valuemin={25}
            aria-valuemax={75}
            tabIndex={layout === "horizontal" ? 0 : -1}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={resized}
            onPointerUp={() => {
              dragging.current = false;
              pref("split", split);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                const next = Math.max(
                  25,
                  Math.min(75, split + (e.key === "ArrowUp" ? -5 : 5)),
                );
                setSplit(next);
                pref("split", next);
              }
            }}
          >
            <GripHorizontal size={18} />
          </div>
          <section className="deck-board">
            <header>
              <div className="deck-zone-tabs">
                {zoneOptions.map((z) => (
                  <button
                    key={z}
                    className={targetZone === z ? "selected" : ""}
                    onClick={() => setZone(z)}
                  >
                    {zones[z]}{" "}
                    <span>
                      {d.entries
                        .filter((e) => e.zone === z)
                        .reduce((sum, e) => sum + e.quantity, 0)}
                    </span>
                  </button>
                ))}
              </div>
              <select
                aria-label="Agrupar cartas del mazo"
                value={grouping}
                onChange={(e) => pref("grouping", e.target.value)}
              >
                <option value="mana">Valor de maná</option>
                <option value="type">Tipo</option>
                <option value="category">Categoría</option>
              </select>
            </header>
            <p className="board-hint">
              El catálogo añade cartas a: <b>{zones[targetZone]}</b>.{" "}
              {zone === "maybe"
                ? "Las candidatas no cuentan para tamaño ni legalidad."
                : rules?.commanders &&
                    !d.entries.some((e) => e.zone === "commander")
                  ? "Escoge Comandante para designar una carta antes de filtrar su identidad."
                  : ""}
            </p>
            <div
              className={`deck-groups ${layout === "vertical" ? "compact" : ""}`}
            >
              {Object.entries(groups).map(([group, rows]) => (
                <section className="deck-group" key={group}>
                  <h3>
                    {group}
                    <span>{rows.reduce((sum, e) => sum + e.quantity, 0)}</span>
                  </h3>
                  <div className="deck-stack-list">
                    {rows.map((entry) => {
                      const card = info.current[entry.card_id];
                      if (!card) return null;
                      const outgoing =
                        entry.zone === "maybe"
                          ? replacementTarget(d, entry)
                          : undefined;
                      const swapQuantity = Math.max(
                        1,
                        Math.min(
                          swapQuantities[entry.card_id] || 1,
                          entry.quantity,
                          outgoing?.quantity || 1,
                        ),
                      );
                      return (
                        <article
                          key={entry.card_id + "|" + entry.zone}
                          className="deck-stack-entry"
                          onMouseEnter={(e) => preview(card, e)}
                          onMouseLeave={unpreview}
                        >
                          {layout === "horizontal" && (
                            <button
                              className="entry-art"
                              aria-label={`Ver ${card.name} en ${zones[entry.zone]}`}
                              onClick={() => inspectCard(entry.card_id)}
                            >
                              <CardImage src={card.image} name={card.name} />
                            </button>
                          )}
                          <div className="entry-strip">
                            {card.is_basic ? (
                              <input
                                className="entry-quantity"
                                type="number"
                                min={1}
                                max={1000}
                                step={1}
                                aria-label={`Cantidad de ${card.name}`}
                                key={entry.quantity}
                                defaultValue={entry.quantity}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") e.currentTarget.blur();
                                }}
                                onBlur={(e) => {
                                  const value = Number(e.target.value);
                                  if (
                                    Number.isInteger(value) &&
                                    value >= 1 &&
                                    value <= 1000
                                  )
                                    change(entry, value - entry.quantity);
                                  else e.target.value = String(entry.quantity);
                                }}
                              />
                            ) : (
                              <b>{entry.quantity}</b>
                            )}
                            <button
                              className="entry-name"
                              onClick={() => inspectCard(entry.card_id)}
                              title={card.name}
                            >
                              {card.name}
                            </button>
                            <button
                              aria-label={`Reducir ${card.name}`}
                              onClick={() => change(entry, -1)}
                            >
                              <Minus size={12} />
                            </button>
                            <button
                              aria-label={`Aumentar ${card.name}`}
                              onClick={() => change(entry, 1)}
                            >
                              <Plus size={12} />
                            </button>
                            <button
                              aria-label={`Retirar ${card.name}`}
                              onClick={() => change(entry, -entry.quantity)}
                            >
                              <X size={12} />
                            </button>
                          </div>
                          <details className="entry-more">
                            <summary aria-label={`Acciones de ${card.name}`}>
                              ···
                            </summary>
                            <div className="entry-details">
                              <small
                                className={
                                  !card.is_basic &&
                                  card.stock.owned < entry.quantity
                                    ? "missing"
                                    : ""
                                }
                              >
                                {card.is_basic && (
                                  <span>
                                    Básica: copias virtuales sin límite de
                                    inventario.{" "}
                                  </span>
                                )}
                                {card.stock.owned} tuyas ·{" "}
                                {card.stock.available} disponibles
                              </small>
                              <label>
                                Mover a
                                <select
                                  aria-label={`Mover ${card.name}`}
                                  value={entry.zone}
                                  onChange={(e) =>
                                    move(entry, e.target.value as Zone)
                                  }
                                >
                                  {zoneOptions.map((z) => (
                                    <option key={z} value={z}>
                                      {zones[z]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <button
                                className="text-button"
                                aria-label={`Usar ${card.name} como portada`}
                                onClick={() =>
                                  model.edit((old) => ({
                                    ...old,
                                    cover_id: entry.printing_id,
                                  }))
                                }
                              >
                                Usar como portada
                              </button>
                              <label>
                                Categoría
                                <input
                                  className="entry-category"
                                  aria-label={`Categoría de ${card.name}`}
                                  placeholder="Sin categoría"
                                  value={entry.category}
                                  maxLength={80}
                                  onChange={(e) =>
                                    model.edit((old) => ({
                                      ...old,
                                      entries: old.entries.map((row) =>
                                        row === entry
                                          ? { ...row, category: e.target.value }
                                          : row,
                                      ),
                                    }))
                                  }
                                />
                              </label>
                            </div>
                          </details>
                          {entry.zone === "maybe" && (
                            <div
                              className="maybe-replacement"
                              onMouseEnter={unpreview}
                            >
                              <label>
                                Sustituiría a
                                <select
                                  aria-label={`Sustituir con ${card.name}`}
                                  value={entry.replacement_card_id || ""}
                                  onChange={(e) =>
                                    model.edit((old) => ({
                                      ...old,
                                      entries: old.entries.map((row) =>
                                        row === entry
                                          ? {
                                              ...row,
                                              replacement_card_id:
                                                e.target.value || null,
                                            }
                                          : row,
                                      ),
                                    }))
                                  }
                                >
                                  <option value="">Sin decidir</option>
                                  {[
                                    ...new Set(
                                      d.entries
                                        .filter(
                                          (e) =>
                                            e.zone !== "maybe" &&
                                            e.card_id !== entry.card_id,
                                        )
                                        .map((e) => e.card_id),
                                    ),
                                  ]
                                    .sort((a, b) =>
                                      (
                                        info.current[a]?.name || a
                                      ).localeCompare(
                                        info.current[b]?.name || b,
                                      ),
                                    )
                                    .map((id) => (
                                      <option key={id} value={id}>
                                        {info.current[id]?.name || id}
                                      </option>
                                    ))}
                                </select>
                              </label>
                              {outgoing && (
                                <>
                                  <small>{zones[outgoing.zone]}</small>
                                  {Math.min(entry.quantity, outgoing.quantity) >
                                    1 && (
                                    <label>
                                      Copias a intercambiar
                                      <input
                                        type="number"
                                        min={1}
                                        max={Math.min(
                                          entry.quantity,
                                          outgoing.quantity,
                                        )}
                                        aria-label={`Copias a intercambiar de ${card.name}`}
                                        value={swapQuantity}
                                        onChange={(e) =>
                                          setSwapQuantities((old) => ({
                                            ...old,
                                            [entry.card_id]:
                                              Number(e.target.value) || 1,
                                          }))
                                        }
                                      />
                                    </label>
                                  )}
                                  <button
                                    className="button"
                                    type="button"
                                    aria-label={`Aplicar cambio de ${card.name}`}
                                    disabled={
                                      busy ||
                                      !swapCards(d, entry.card_id, swapQuantity)
                                    }
                                    onClick={() =>
                                      model.edit(
                                        (old) =>
                                          swapCards(
                                            old,
                                            entry.card_id,
                                            swapQuantity,
                                          ) || old,
                                      )
                                    }
                                  >
                                    Aplicar cambio
                                    {swapQuantity > 1
                                      ? ` · ${swapQuantity} copias`
                                      : ""}
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                    {!rows.length && <div className="empty-mana-slot">◇</div>}
                  </div>
                </section>
              ))}
              {!entries.length && (
                <p className="board-empty">
                  Añade cartas desde el catálogo. No se reservarán copias
                  físicas hasta que tú lo decidas.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
      <details className="deck-description">
        <summary>Notas del mazo</summary>
        <textarea
          aria-label="Descripción del mazo"
          rows={3}
          value={d.description}
          onChange={(e) =>
            model.edit((old) => ({ ...old, description: e.target.value }))
          }
          placeholder="El plan, las ideas pendientes, la historia del mazo…"
          maxLength={5000}
        />
      </details>
      {showFilters && (
        <div className="deck-filter-host explorer">
          <button
            className="filter-backdrop"
            aria-label="Cerrar filtros del catálogo"
            onClick={closeFilters}
          />
          <Filters
            params={filters}
            update={updateFilter}
            options={options.data}
            onClose={closeFilters}
          />
        </div>
      )}
      {hover && !inspect && (
        <div
          className="deck-hover-preview"
          style={{ left: hover.x, top: hover.y }}
          aria-hidden="true"
        >
          <CardImage src={hover.card.image} name={hover.card.name} />
          <span>{hover.card.name}</span>
        </div>
      )}
      {inspect && (
        <CardDetailModal id={inspect} onClose={() => setInspect(null)} />
      )}
      {assign && (
        <DeckAssignments
          deck={remote}
          onClose={() => setAssign(false)}
          onSaved={model.replace}
        />
      )}
      {versionsOpen && (
        <div className="panel deck-versions">
          <header>
            <h2>Instantáneas de la lista</h2>
            <button
              aria-label="Cerrar versiones"
              onClick={() => setVersionsOpen(false)}
            >
              <X size={17} />
            </button>
          </header>
          {versions.data?.length ? (
            versions.data.map((v) => (
              <div key={v.id}>
                <span>{v.name}</span>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "¿Restaurar esta lista? Las asignaciones se conservarán y se revisarán si dejan de coincidir.",
                      )
                    )
                      void operation(async (deck) => {
                        const response = await api<DeckDetail>(
                          `/decks/${id}/versions/${v.id}/restore`,
                          {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              revision: deck.revision,
                              name: "Restaurar",
                            }),
                          },
                        );
                        model.replace(response);
                      });
                  }}
                >
                  Restaurar
                </button>
              </div>
            ))
          ) : (
            <p className="muted">Todavía no hay instantáneas.</p>
          )}
        </div>
      )}
    </div>
  );
}
