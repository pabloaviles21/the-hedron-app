import { useState, useEffect, useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  SlidersHorizontal,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Layers3,
  Star,
  Download,
} from "lucide-react";
import { api } from "./api";
import type { CollectionResult, FilterOptions } from "./types";
import CollectionCard from "./components/CollectionCard";
import CardDetailModal from "./components/CardDetailModal";
import Filters from "./components/Filters";
import AddCollectionCards from "./components/AddCollectionCards";
export default function Collection() {
  const [adding, setAdding] = useState(false),
    [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState(""),
    [additionNotice, setAdditionNotice] = useState("");
  const [params, setParams] = useSearchParams(),
    [showFilters, setShowFilters] = useState(() => window.innerWidth > 900),
    [selected, setSelected] = useState<string | null>(null),
    [search, setSearch] = useState(params.get("q") || "");
  const closeFilters = useCallback(() => setShowFilters(false), []);
  const { data: options } = useQuery({
    queryKey: ["options"],
    queryFn: () => api<FilterOptions>("/filters/options"),
  });
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["collection", params.toString()],
    queryFn: () => api<CollectionResult>("/collection?" + params),
    placeholderData: (previous) => previous,
  });
  function update(key: string, value: string) {
    setParams(
      (old) => {
        const p = new URLSearchParams(old);
        if (value) p.set(key, value);
        else p.delete(key);
        if (key !== "page") p.delete("page");
        return p;
      },
      { replace: true },
    );
  }
  useEffect(() => {
    setSearch(params.get("q") || "");
  }, [params.get("q")]);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [params.get("page")]);
  useEffect(() => {
    if (!data || isFetching) return;
    const lastPage = Math.max(1, Math.ceil(data.total / data.page_size));
    if (data.page > lastPage) update("page", String(lastPage));
  }, [data?.total, data?.page, data?.page_size, isFetching]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== (params.get("q") || "")) update("q", search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const selectedIndex = data?.items.findIndex((c) => c.id === selected) ?? -1;
  async function exportCollection() {
    setExporting(true);
    setExportError("");
    try {
      const response = await fetch("/api/collection/export");
      if (!response.ok)
        throw new Error(
          "No se pudo exportar la colección. Inténtalo de nuevo.",
        );
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "the-hedron-coleccion.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setExportError(
        e instanceof TypeError
          ? "No se pudo conectar con The Hedron para exportar la colección."
          : (e as Error).message,
      );
    } finally {
      setExporting(false);
    }
  }
  const filters = [...params.entries()].filter(
    ([k]) => !["page", "sort", "page_size"].includes(k),
  );
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">TU ARCHIVO PERSONAL DE MAGIC</p>
          <h1>
            Mi colección<span className="title-dot">.</span>
          </h1>
          <p>Cada carta tiene una historia. Encuentra la siguiente.</p>
        </div>
        <div className="collection-actions">
          <button
            className="button"
            disabled={exporting}
            title="Exporta toda la colección, sin aplicar los filtros de la vista"
            onClick={() => void exportCollection()}
          >
            <Download size={17} />{" "}
            {exporting ? "Exportando…" : "Exportar CSV completo"}
          </button>
          <button className="button primary" onClick={() => setAdding(true)}>
            <Plus size={17} /> Añadir cartas
          </button>
          <Link className="button" to="/import">
            <Plus size={17} /> Importar colección
          </Link>
        </div>
      </header>
      {exportError && (
        <p className="error" role="alert">
          {exportError}
        </p>
      )}
      {additionNotice && (
        <p className="success" role="status">
          {additionNotice}
        </p>
      )}
      {adding && (
        <AddCollectionCards
          onClose={() => setAdding(false)}
          onAdded={(message) => {
            setAdding(false);
            setAdditionNotice(message);
          }}
        />
      )}
      <div className="explorer-toolbar">
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Buscar por nombre"
            placeholder="Buscar una carta por su nombre…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              aria-label="Limpiar búsqueda"
              onClick={() => {
                setSearch("");
                update("q", "");
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          className={showFilters ? "button active" : "button"}
          onClick={() => setShowFilters(!showFilters)}
          aria-expanded={showFilters}
          aria-controls="collection-filters"
        >
          <SlidersHorizontal size={16} /> Filtros{" "}
          {filters.length > 0 && (
            <span className="count">{filters.length}</span>
          )}
        </button>
      </div>
      <div className="collection-shortcuts">
        <button
          className={`text-button favorite-filter ${params.get("favorites_only") === "true" ? "selected" : ""}`}
          aria-pressed={params.get("favorites_only") === "true"}
          onClick={() =>
            update(
              "favorites_only",
              params.get("favorites_only") === "true" ? "" : "true",
            )
          }
        >
          <Star size={14} /> Solo favoritas
        </button>
        <span>Los pequeños tesoros de tu archivo</span>
      </div>
      <div className={`explorer ${showFilters ? "with-filters" : ""}`}>
        <section className="results" aria-busy={isFetching}>
          <div className="results-toolbar">
            <span>
              <b>{data?.total ?? "—"}</b> cartas únicas
            </span>
            <div>
              {filters.length > 0 && (
                <button
                  className="text-button"
                  onClick={() => {
                    setParams({});
                    setSearch("");
                  }}
                >
                  Limpiar filtros
                </button>
              )}
              <select
                aria-label="Ordenar"
                value={params.get("sort") || "name"}
                onChange={(e) => update("sort", e.target.value)}
              >
                {Object.entries({
                  name: "Nombre A–Z",
                  name_desc: "Nombre Z–A",
                  mana: "Menor valor de maná",
                  mana_desc: "Mayor valor de maná",
                  rarity: "Rareza",
                  copies: "Más copias",
                  copies_asc: "Menos copias",
                  price: "Mayor precio unitario",
                  price_asc: "Menor precio unitario",
                  value: "Mayor valor total",
                }).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {isPending ? (
            <div className="card-grid" aria-label="Cargando colección">
              {Array.from({ length: 12 }, (_, i) => (
                <div className="skeleton" key={i} />
              ))}
            </div>
          ) : error ? (
            <div className="empty" role="alert">
              <h2>No se pudo cargar la colección</h2>
              <p>{error.message}</p>
              <button onClick={() => refetch()} className="button">
                Reintentar
              </button>
            </div>
          ) : data?.items.length ? (
            <>
              <div className="card-grid">
                {data.items.map((card) => (
                  <CollectionCard
                    key={card.id}
                    card={card}
                    onClick={() => setSelected(card.id)}
                  />
                ))}
              </div>
              <div className="pagination">
                <button
                  className="button"
                  disabled={data.page <= 1}
                  onClick={() => update("page", String(data.page - 1))}
                >
                  <ChevronLeft size={16} /> Anterior
                </button>
                <span>
                  Página {data.page} de{" "}
                  {Math.max(1, Math.ceil(data.total / data.page_size))}
                </span>
                <button
                  className="button"
                  disabled={data.page * data.page_size >= data.total}
                  onClick={() => update("page", String(data.page + 1))}
                >
                  Siguiente <ChevronRight size={16} />
                </button>
              </div>
            </>
          ) : (
            <div className="empty">
              <Layers3 size={40} />
              <h2>
                {filters.length
                  ? "Ninguna carta coincide"
                  : "Tu colección empieza aquí"}
              </h2>
              <p>
                {filters.length
                  ? "Prueba con otros filtros o limpia la búsqueda."
                  : "Importa tu CSV de ManaBox y explora las cartas que ya son tuyas."}
              </p>
              {filters.length ? (
                <button
                  className="button"
                  onClick={() => {
                    setParams({});
                    setSearch("");
                  }}
                >
                  Limpiar filtros
                </button>
              ) : (
                <Link to="/import" className="button primary">
                  Importar primer CSV
                </Link>
              )}
            </div>
          )}
        </section>
        {showFilters && (
          <>
            <button
              className="filter-backdrop"
              aria-label="Cerrar panel de filtros"
              onClick={closeFilters}
            />
            <Filters
              params={params}
              update={update}
              options={options}
              onClose={closeFilters}
            />
          </>
        )}
      </div>
      {selected && (
        <CardDetailModal
          id={selected}
          allowInventoryRemoval
          onClose={() => setSelected(null)}
          onPrevious={
            selectedIndex > 0
              ? () => setSelected(data!.items[selectedIndex - 1].id)
              : undefined
          }
          onNext={
            data && selectedIndex < data.items.length - 1
              ? () => setSelected(data.items[selectedIndex + 1].id)
              : undefined
          }
        />
      )}
    </>
  );
}
