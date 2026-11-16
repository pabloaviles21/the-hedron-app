import { useState, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { api, date, labels } from "./api";
import type { ImportPreview, FilterOptions } from "./types";
export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null),
    [mode, setMode] = useState("full"),
    [folders, setFolders] = useState<string[]>([]),
    [includeLists, setIncludeLists] = useState(false),
    [cacheOnly, setCacheOnly] = useState(false),
    [mapping, setMapping] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<ImportPreview | null>(null),
    [reconciliation, setReconciliation] = useState<Record<number, number>>({}),
    [success, setSuccess] = useState(false),
    [allowEmpty, setAllowEmpty] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    client = useQueryClient();
  const { data: options } = useQuery({
    queryKey: ["options"],
    queryFn: () => api<FilterOptions>("/filters/options"),
  });
  const { data: history } = useQuery({
    queryKey: ["imports"],
    queryFn: () =>
      api<
        {
          id: string;
          date: string;
          filename: string;
          mode: string;
          status: string;
        }[]
      >("/imports"),
  });
  const mutation = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("file", file!);
      form.append("mode", mode);
      form.append("folders", JSON.stringify(folders));
      form.append("mapping", JSON.stringify(mapping));
      form.append("include_lists", String(includeLists));
      form.append("cache_only", String(cacheOnly));
      return api<ImportPreview>("/imports/preview", {
        method: "POST",
        body: form,
      });
    },
    onSuccess: (p) => {
      setPreview(p);
      setReconciliation({});
      client.invalidateQueries({ queryKey: ["imports"] });
    },
  });
  const confirm = useMutation({
    mutationFn: () =>
      api("/imports/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: preview!.id,
          allow_empty_scope: allowEmpty,
          manual_reconciliation: reconciliation,
        }),
      }),
    onSuccess: () => {
      setSuccess(true);
      client.invalidateQueries();
    },
  });
  const busy = mutation.isPending || confirm.isPending;
  function reset() {
    setPreview(null);
    setReconciliation({});
    setSuccess(false);
    mutation.reset();
    confirm.reset();
  }
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">DE MANABOX A TU ARCHIVO</p>
          <h1>
            Importar colección<span className="title-dot">.</span>
          </h1>
          <p>Tu inventario actualizado, sin duplicar las copias.</p>
        </div>
      </header>
      <div className="import-layout">
        <section className="panel">
          <div className="step-title">
            <span>01</span>
            <h2>Selecciona tu archivo</h2>
          </div>
          <div
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy) {
                setFile(e.dataTransfer.files[0] || null);
                reset();
              }
            }}
          >
            <FileSpreadsheet size={38} />
            <h3>{file ? file.name : "Arrastra aquí tu CSV de ManaBox"}</h3>
            <p>CSV · hasta 25 MB · el archivo original no se modifica</p>
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                reset();
              }}
            />
            <button
              disabled={busy}
              className="button"
              onClick={() => input.current?.click()}
            >
              Seleccionar archivo
            </button>
          </div>
          <fieldset disabled={busy}>
            <legend>Alcance de la importación</legend>
            <label className="radio-row">
              <input
                type="radio"
                checked={mode === "full"}
                onChange={() => {
                  setMode("full");
                  reset();
                }}
              />
              Colección completa
            </label>
            <p className="muted">
              Actualiza toda la colección con el CSV. Las altas manuales
              ausentes se conservan; las coincidentes toman la cantidad del CSV
              sin sumarse otra vez.
            </p>
            <label className="radio-row">
              <input
                type="radio"
                checked={mode === "partial"}
                onChange={() => {
                  setMode("partial");
                  reset();
                }}
              />
              Solo determinadas carpetas
            </label>
            <p className="muted">
              Conserva las demás carpetas. Sin selección explícita, el alcance
              son las carpetas presentes en el CSV. También protege las altas
              manuales ausentes dentro de las carpetas seleccionadas.
            </p>
            {mode === "partial" && (
              <div className="folder-choices">
                {options?.folders.map((folder) => (
                  <label className="radio-row" key={folder}>
                    <input
                      type="checkbox"
                      checked={folders.includes(folder)}
                      onChange={() => {
                        setFolders(
                          folders.includes(folder)
                            ? folders.filter((f) => f !== folder)
                            : [...folders, folder],
                        );
                        reset();
                      }}
                    />
                    {folder}
                  </label>
                ))}
              </div>
            )}
            <label className="radio-row">
              <input
                type="checkbox"
                checked={includeLists}
                onChange={(e) => {
                  setIncludeLists(e.target.checked);
                  reset();
                }}
              />
              Incluir expresamente listas, mazos y wishlists como inventario
              físico
            </label>
          </fieldset>
          <fieldset disabled={busy}>
            <legend>Datos de las cartas</legend>
            <label className="radio-row">
              <input
                type="checkbox"
                checked={cacheOnly}
                onChange={(e) => {
                  setCacheOnly(e.target.checked);
                  reset();
                }}
              />
              Usar solo la caché local (sin consultar Scryfall)
            </label>
            <p className="muted">
              Por defecto se reutilizan las impresiones guardadas y solo se
              descargan las nuevas en lotes de hasta 75. El modo sin conexión
              permite actualizar cantidades si todas las impresiones ya están
              guardadas; si falta alguna, se indicará antes de confirmar.
            </p>
          </fieldset>
          <details>
            <summary>Correspondencia de columnas (opcional)</summary>
            <p className="muted">
              Indica el encabezado exacto del CSV solo cuando la detección
              automática no sea correcta.
            </p>
            <div className="mapping">
              {Object.entries({
                name: "Nombre",
                quantity: "Cantidad",
                scryfall_id: "Scryfall ID",
                set_code: "Código expansión",
                collector_number: "Número colección",
                language: "Idioma",
                condition: "Condición",
                finish: "Acabado",
                folder: "Carpeta",
                folder_type: "Tipo de carpeta",
              }).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    value={mapping[key] || ""}
                    placeholder="Automático"
                    onChange={(e) => {
                      setMapping((old) => {
                        const next = { ...old };
                        if (e.target.value) next[key] = e.target.value;
                        else delete next[key];
                        return next;
                      });
                      reset();
                    }}
                  />
                </label>
              ))}
            </div>
          </details>
          <button
            className="button primary full-width"
            disabled={!file || busy}
            onClick={() => {
              setSuccess(false);
              mutation.mutate();
            }}
          >
            <Upload size={17} />
            {mutation.isPending
              ? "Identificando impresiones…"
              : "Previsualizar importación"}
          </button>
          {mutation.isPending && (
            <p className="muted" role="status">
              {cacheOnly
                ? "Comprobando el CSV con los metadatos locales, sin acceso a Scryfall…"
                : "Reutilizando la caché local y descargando solo las impresiones nuevas en lotes de hasta 75. No cierres esta ventana."}
            </p>
          )}
          {mutation.error && (
            <p className="error" role="alert">
              {mutation.error.message}
            </p>
          )}
        </section>
        <section className="panel">
          <div className="step-title">
            <span>02</span>
            <h2>Revisa los cambios</h2>
          </div>
          {success ? (
            <div className="empty">
              <CheckCircle2 size={40} />
              <h2>Colección actualizada</h2>
              <p>
                Se ha guardado una copia de seguridad del inventario anterior.
              </p>
              <Link className="button primary" to="/collection">
                Explorar mis cartas <ArrowRight size={16} />
              </Link>
            </div>
          ) : preview ? (
            <>
              <div className="preview-stats">
                {[
                  ["Filas reconocidas", preview.recognized_rows],
                  ["Copias reconocidas", preview.recognized_copies],
                  ["Copias nuevas", preview.new_copies],
                  [
                    "Copias eliminadas",
                    preview.removed_copies +
                      Object.values(reconciliation).reduce((a, b) => a + b, 0),
                  ],
                  ["Cantidades modificadas", preview.modified_quantities],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <b>{value}</b>
                  </div>
                ))}
              </div>
              <p className="muted">
                Se conservarán{" "}
                {(preview.preserved_manual_copies || 0) -
                  Object.values(reconciliation).reduce((a, b) => a + b, 0)}{" "}
                copias de altas manuales que no figuran en el CSV. Para evitar
                duplicados, las coincidencias se identifican por impresión,
                idioma, estado, acabado y carpeta.
              </p>
              {(preview.manual_overlaps || []).length > 0 && (
                <div className="warning">
                  <h3>Revisa posibles duplicados de altas manuales</h3>
                  <p>
                    Coincide la impresión, pero cambian otros datos. Indica si
                    ManaBox ya incluye esas copias o si son ejemplares
                    adicionales. No se elimina ninguna sin tu elección.
                  </p>
                  {preview.manual_overlaps!.map((overlap) => {
                    const quantity = Math.min(
                      overlap.manual_quantity,
                      overlap.csv_quantity,
                    );
                    return (
                      <div key={overlap.item_id}>
                        <p>
                          <b>{overlap.name}</b> · {overlap.manual_quantity}{" "}
                          manuales · {overlap.language} ·{" "}
                          {labels[overlap.finish] || overlap.finish} ·{" "}
                          {overlap.condition} · {overlap.folder}
                        </p>
                        {overlap.matches.map((match, index) => (
                          <p className="muted" key={index}>
                            ManaBox: {match.quantity} · {match.language} ·{" "}
                            {labels[match.finish] || match.finish} ·{" "}
                            {match.condition} · {match.folder}
                          </p>
                        ))}
                        <label>
                          ¿Son las mismas copias?
                          <select
                            aria-label={`Conciliar ${overlap.name} ${overlap.item_id}`}
                            value={
                              reconciliation[overlap.item_id] === undefined
                                ? ""
                                : reconciliation[overlap.item_id] > 0
                                  ? "included"
                                  : "keep"
                            }
                            disabled={busy}
                            onChange={(e) =>
                              setReconciliation((old) => ({
                                ...old,
                                [overlap.item_id]:
                                  e.target.value === "included" ? quantity : 0,
                              }))
                            }
                          >
                            <option value="" disabled>
                              Selecciona una opción
                            </option>
                            <option value="keep">
                              Son copias adicionales: conservar las manuales
                            </option>
                            <option value="included">
                              ManaBox ya incluye {quantity}: evitar duplicado
                            </option>
                          </select>
                        </label>
                        {(reconciliation[overlap.item_id] || 0) > 0 && (
                          <label>
                            Cantidad ya incluida en ManaBox
                            <input
                              type="number"
                              min={1}
                              max={quantity}
                              aria-label={`Cantidad ya incluida ${overlap.name} ${overlap.item_id}`}
                              value={reconciliation[overlap.item_id]}
                              disabled={busy}
                              onChange={(e) =>
                                setReconciliation((old) => ({
                                  ...old,
                                  [overlap.item_id]: Math.max(
                                    1,
                                    Math.min(
                                      quantity,
                                      Number(e.target.value) || 1,
                                    ),
                                  ),
                                }))
                              }
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}
                  <p>
                    Si una copia manual estaba reservada, revisa el montaje del
                    mazo después de conciliarla.
                  </p>
                </div>
              )}
              {preview.resolution && (
                <p className="muted">
                  Metadatos: {preview.resolution.cached} impresiones en caché ·{" "}
                  {preview.resolution.downloaded} descargadas ·{" "}
                  {preview.resolution.requests} consultas por lotes a Scryfall.
                </p>
              )}
              <p className="muted">
                Alcance:{" "}
                {mode === "full"
                  ? "toda la colección"
                  : preview.folders.join(", ") || "sin carpetas"}
              </p>
              {preview.excluded.length > 0 && (
                <p>
                  Se excluyeron {preview.excluded.length} filas de listas no
                  físicas.
                </p>
              )}
              {[...preview.errors, ...preview.unresolved].length > 0 && (
                <div className="import-errors" role="alert">
                  <h3>Corrige estas filas antes de continuar</h3>
                  {[...preview.errors, ...preview.unresolved].map((e, i) => (
                    <p key={i}>
                      Fila {e.line}: {e.error}
                    </p>
                  ))}
                </div>
              )}
              {preview.removed_copies > 0 && (
                <p className="warning">
                  Esta operación retirará {preview.removed_copies} copias del
                  inventario actual. Se creará una copia de seguridad antes del
                  cambio.
                </p>
              )}
              {mode === "partial" && preview.recognized_copies === 0 && (
                <label className="radio-row">
                  <input
                    type="checkbox"
                    checked={allowEmpty}
                    onChange={(e) => setAllowEmpty(e.target.checked)}
                  />
                  Confirmo retirar las copias importadas de las carpetas
                  seleccionadas, conservando las altas manuales pendientes
                </label>
              )}
              <button
                className="button primary full-width"
                disabled={
                  !preview.can_confirm ||
                  busy ||
                  (preview.manual_overlaps || []).some(
                    (overlap) => reconciliation[overlap.item_id] === undefined,
                  ) ||
                  (preview.recognized_copies === 0 && !allowEmpty)
                }
                onClick={() => confirm.mutate()}
              >
                {confirm.isPending ? "Guardando…" : "Confirmar importación"}
              </button>
              {confirm.error && (
                <p className="error" role="alert">
                  {confirm.error.message}
                </p>
              )}
            </>
          ) : (
            <div className="empty preview-empty">
              <CheckCircle2 size={32} />
              <h3>Primero revisa, después importa</h3>
              <p>
                Aquí verás las copias nuevas, las eliminadas y cualquier fila
                que necesite atención.
              </p>
            </div>
          )}
        </section>
      </div>
      <section className="panel history">
        <h2>Importaciones recientes</h2>
        {history?.length ? (
          <div className="history-list">
            {history.map((h) => (
              <div key={h.id}>
                <FileSpreadsheet size={18} />
                <span>
                  <b>{h.filename}</b>
                  <small>
                    {date(h.date)} · {labels[h.mode]}
                  </small>
                </span>
                <span className="badge">{labels[h.status]}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Todavía no has importado ningún archivo.</p>
        )}
      </section>
    </>
  );
}
