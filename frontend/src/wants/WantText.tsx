import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, labels, money } from "../api";
import DeckDialog from "../decks/DeckDialog";
import type { Want } from "./types";

interface Preview {
  entries: {
    printing_id: string;
    name: string;
    set_code: string;
    number: string;
    quantity: number;
    finish: string;
    unit_price: number | null;
  }[];
  errors: { line: number; error: string }[];
  copies: number;
  can_confirm: boolean;
}

export default function WantText({
  want,
  mode,
  onClose,
  onSaved,
}: {
  want: Want;
  mode: "import" | "export";
  onClose: () => void;
  onSaved: (want: Want) => void;
}) {
  const [text, setText] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const exported = useQuery({
    queryKey: ["want-text", want.id, want.revision],
    queryFn: () => api<{ text: string }>(`/wants/${want.id}/text`),
    enabled: mode === "export",
  });
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(value: string) {
    setText(value);
    setPreview(null);
    setError("");
  }
  return (
    <DeckDialog
      title={
        mode === "import"
          ? "Importar Wants como texto"
          : "Exportar Wants como texto"
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {mode === "import" ? (
        <>
          <p className="muted">
            Una carta por línea: cantidad y nombre. Puedes indicar expansión,
            número y acabado: 2 Sol Ring (CMM) 410 [foil]. Sin impresión
            concreta se propone una versión y podrás revisarla antes de
            importar. Las cantidades se suman a la lista actual.
          </p>
          <label>
            Archivo de texto
            <input
              type="file"
              accept=".txt,text/plain"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  void run(async () => {
                    if (file.size > 200000)
                      throw new Error("El archivo supera los 200 KB.");
                    edit(await file.text());
                  });
              }}
            />
          </label>
          <label>
            Lista de cartas
            <textarea
              rows={8}
              maxLength={200000}
              value={text}
              disabled={busy}
              onChange={(e) => edit(e.target.value)}
              placeholder={"2 Sol Ring\n1 Lightning Bolt (M11) 149 [foil]"}
            />
          </label>
          <button
            className="button"
            disabled={busy || !text.trim()}
            onClick={() =>
              void run(async () => {
                setPreview(
                  await api<Preview>(`/wants/${want.id}/text/preview`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ text }),
                  }),
                );
              })
            }
          >
            {busy ? "Procesando…" : "Revisar importación"}
          </button>
          {preview && (
            <div className="want-text-preview">
              <p>{preview.copies} copias reconocidas</p>
              {preview.errors.map((e, i) => (
                <p className="error" key={i}>
                  Línea {e.line}: {e.error}
                </p>
              ))}
              {preview.entries.map((e) => (
                <p key={e.printing_id + e.finish}>
                  {e.quantity} × {e.name} · {e.set_code.toUpperCase()} #
                  {e.number} · {labels[e.finish] || e.finish} ·{" "}
                  {money(e.unit_price)} / carta
                </p>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            El texto conserva cantidades, impresiones y acabados. Puedes
            copiarlo o descargarlo como .txt.
          </p>
          {exported.isPending ? (
            <p className="loading">Preparando el texto…</p>
          ) : exported.error ? (
            <p className="error">{exported.error.message}</p>
          ) : (
            <label>
              Texto de la lista
              <textarea rows={10} readOnly value={exported.data?.text || ""} />
            </label>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="dialog-actions">
        <button className="button" disabled={busy} onClick={onClose}>
          Cerrar
        </button>
        {mode === "import" ? (
          <button
            className="button primary"
            disabled={busy || !preview?.can_confirm}
            onClick={() =>
              void run(async () => {
                const result = await api<Want>(
                  `/wants/${want.id}/text/confirm`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      revision: want.revision,
                      entries: preview!.entries.map(
                        ({ printing_id, quantity, finish }) => ({
                          printing_id,
                          quantity,
                          finish,
                        }),
                      ),
                    }),
                  },
                );
                onSaved(result);
                onClose();
              })
            }
          >
            Importar a la lista
          </button>
        ) : (
          <>
            <button
              className="button"
              disabled={!exported.data}
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(exported.data!.text);
                  setNotice("Texto copiado.");
                })
              }
            >
              Copiar texto
            </button>
            <button
              className="button primary"
              disabled={!exported.data}
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([exported.data!.text], {
                    type: "text/plain;charset=utf-8",
                  }),
                );
                const link = document.createElement("a");
                link.href = url;
                link.download =
                  want.name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_") + ".txt";
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              Descargar .txt
            </button>
          </>
        )}
      </div>
    </DeckDialog>
  );
}
