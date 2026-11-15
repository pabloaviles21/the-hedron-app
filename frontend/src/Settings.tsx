import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, RefreshCw } from "lucide-react";
import { api, date } from "./api";
import { usePriceSync, type PriceSyncStatus } from "./priceSync";
export default function Settings() {
  const client = useQueryClient();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () =>
      api<{
        status: string;
        version: string;
        data_directory: string;
        last_import: string | null;
      }>("/health"),
  });
  const status = usePriceSync();
  const refresh = useMutation({
    mutationFn: () =>
      api<PriceSyncStatus>("/scryfall/refresh/start?force=true", {
        method: "POST",
      }),
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey: ["scryfall"] });
      client.setQueryData(["scryfall"], data);
    },
  });
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">TU COLECCIÓN, EN LOCAL</p>
          <h1>
            Ajustes<span className="title-dot">.</span>
          </h1>
          <p>Los datos son tuyos y permanecen en tu equipo.</p>
        </div>
      </header>
      <section className="panel settings">
        <Database className="accent" />
        <h2>Almacenamiento local</h2>
        {health.error ? (
          <p role="alert" className="error">
            {health.error.message}
          </p>
        ) : (
          <dl>
            <dt>Estado de la base de datos</dt>
            <dd>{health.data ? "SQLite · conectada" : "Comprobando…"}</dd>
            <dt>Directorio de datos</dt>
            <dd className="path">{health.data?.data_directory || "—"}</dd>
            <dt>Última importación</dt>
            <dd>{date(health.data?.last_import || null)}</dd>
            <dt>Versión</dt>
            <dd>{health.data?.version || "—"}</dd>
          </dl>
        )}
      </section>
      <section className="panel settings">
        <RefreshCw className="accent" />
        <h2>Metadatos y precios de Scryfall</h2>
        <p>
          Abre con los precios guardados y los renueva en segundo plano al
          iniciar si la última actualización completa tiene más de 24 horas.
          Incluye tu colección y las impresiones elegidas en mazos y Wants.
          Requiere Internet.
        </p>
        {status.error && (
          <p className="error" role="alert">
            {status.error.message}
          </p>
        )}
        <dl>
          <dt>Impresiones en caché</dt>
          <dd>{status.data?.printings_cached ?? "—"}</dd>
          <dt>Última actualización completa de precios</dt>
          <dd>{date(status.data?.last_successful_refresh || null)}</dd>
          <dt>Actualización automática al abrir</dt>
          <dd>
            {status.data?.automatic_refresh === false
              ? "Desactivada"
              : "Cada 24 horas como máximo"}
          </dd>
        </dl>
        <button
          className="button primary"
          disabled={refresh.isPending || status.data?.busy}
          onClick={() => refresh.mutate()}
        >
          <RefreshCw size={16} />
          {refresh.isPending || status.data?.running
            ? "Actualizando…"
            : "Actualizar metadatos y precios"}
        </button>
        {refresh.error && (
          <p className="error" role="alert">
            {refresh.error.message}
          </p>
        )}
        {status.data?.running && (
          <p role="status">
            {status.data.processed} / {status.data.total} impresiones revisadas.
            <progress
              aria-label="Actualización de precios"
              max={status.data.total || 1}
              value={status.data.processed}
            />
          </p>
        )}
        {!status.data?.running && status.data?.finished_at && (
          <p role="status">{status.data.updated} impresiones actualizadas.</p>
        )}
        {status.data?.last_refresh_error && (
          <p className="error" role="alert">
            {status.data.last_refresh_error} Puedes reintentar con el botón de
            actualización.
          </p>
        )}
        <p className="muted">
          Los precios en euros son orientativos, no una tasación. Los acabados
          sin precio específico aparecen como desconocidos.
        </p>
        <p className="muted">
          Datos e imágenes de{" "}
          <a href="https://scryfall.com" target="_blank" rel="noreferrer">
            Scryfall
          </a>
          . Proyecto personal no afiliado a Wizards of the Coast.
        </p>
      </section>
    </>
  );
}
