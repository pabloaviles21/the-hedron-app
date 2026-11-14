import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, RefreshCw } from "lucide-react";
import { api, date } from "./api";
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
  const status = useQuery({
    queryKey: ["scryfall"],
    queryFn: () =>
      api<{
        printings_cached: number;
        last_update: string | null;
        busy: boolean;
      }>("/scryfall/status"),
  });
  const refresh = useMutation({
    mutationFn: () =>
      api<{ updated: number; errors: { id: string; error: string }[] }>(
        "/scryfall/refresh",
        { method: "POST" },
      ),
    onSuccess: () => client.invalidateQueries(),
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
          Actualiza las impresiones que posees sin cambiar cantidades, carpetas
          ni condiciones. Requiere conexión a Internet.
        </p>
        {status.error && (
          <p className="error" role="alert">
            {status.error.message}
          </p>
        )}
        <dl>
          <dt>Impresiones en caché</dt>
          <dd>{status.data?.printings_cached ?? "—"}</dd>
          <dt>Última actualización</dt>
          <dd>{date(status.data?.last_update || null)}</dd>
        </dl>
        <button
          className="button primary"
          disabled={refresh.isPending || status.data?.busy}
          onClick={() => refresh.mutate()}
        >
          <RefreshCw size={16} />
          {refresh.isPending
            ? "Actualizando…"
            : "Actualizar metadatos y precios"}
        </button>
        {refresh.error && (
          <p className="error" role="alert">
            {refresh.error.message}
          </p>
        )}
        {refresh.data && (
          <p role="status">
            {refresh.data.updated} impresiones actualizadas.
            {refresh.data.errors.map((e) => (
              <span key={e.id} className="error">
                {" "}
                {e.error}
              </span>
            ))}
          </p>
        )}
        <p className="muted">
          Los precios en euros son orientativos, no una tasación. Los acabados
          sin precio específico aparecen como desconocidos.
        </p>
      </section>
    </>
  );
}
