import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import type { Format, ListPreview, DeckDetail } from "./types";
import DeckDialog from "./DeckDialog";
export default function DeckWizard({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(""),
    [format, setFormat] = useState("commander"),
    [method, setMethod] = useState("empty"),
    [text, setText] = useState(""),
    [resolutions, setResolutions] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<ListPreview | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const navigate = useNavigate(),
    client = useQueryClient();
  const formats = useQuery({
    queryKey: ["deck-formats"],
    queryFn: () => api<Format[]>("/decks/formats"),
  });
  async function run(confirm: boolean) {
    setBusy(true);
    setError("");
    try {
      if (method === "import" && !confirm) {
        setPreview(
          await api<ListPreview>("/decks/imports/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, resolutions }),
          }),
        );
        return;
      }
      const value = await api<DeckDetail>(
        method === "import" ? "/decks/imports/confirm" : "/decks",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            format,
            ...(method === "import" ? { token: preview!.token } : {}),
          }),
        },
      );
      client.invalidateQueries({ queryKey: ["decks"] });
      navigate("/decks/" + value.id);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DeckDialog title="Invocar un nuevo mazo" onClose={onClose}>
      <p className="muted">Una idea, un comandante, una nueva historia.</p>
      <label>
        Nombre del mazo
        <input
          autoFocus
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          placeholder="El nombre de tu próxima aventura"
        />
      </label>
      <label>
        Formato
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          {formats.data?.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cómo quieres empezar
        <select
          value={method}
          onChange={(e) => {
            setMethod(e.target.value);
            setPreview(null);
          }}
        >
          <option value="empty">Un mazo vacío</option>
          <option value="collection">Elegir cartas de mi colección</option>
          <option value="import">Importar una lista de texto</option>
        </select>
      </label>
      {method === "import" && (
        <>
          <label>
            Lista de cartas
            <textarea
              rows={8}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setPreview(null);
              }}
              placeholder={
                "Commander\n1 Nombre del comandante\n\nDeck\n1 Sol Ring"
              }
            />
          </label>
          <label className="file-label">
            O seleccionar archivo de texto
            <input
              type="file"
              accept=".txt,.dek,text/plain"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setText(await file.text());
                  setPreview(null);
                }
              }}
            />
          </label>
          {preview && (
            <div className="deck-import-preview">
              <p>
                {preview.rows} entradas reconocidas · {preview.copies} copias
              </p>
              {preview.errors.map((issue, index) => (
                <div key={index} className="error">
                  Línea {issue.line}: {issue.name} · {issue.error}
                  {issue.choices && (
                    <select
                      aria-label={`Resolver línea ${issue.line}`}
                      value={resolutions[issue.line] || ""}
                      onChange={(e) => {
                        setResolutions((old) => ({
                          ...old,
                          [issue.line]: e.target.value,
                        }));
                        setPreview(null);
                      }}
                    >
                      <option value="">Elegir carta</option>
                      {issue.choices.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.id}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
              {preview.can_confirm && (
                <p className="muted">
                  No se modificará tu inventario físico. Revisa y confirma la
                  creación.
                </p>
              )}
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button" onClick={onClose}>
          Cancelar
        </button>
        {method === "import" && (!preview || !preview.can_confirm) ? (
          <button
            className="button primary"
            disabled={busy || !text.trim() || !name.trim()}
            onClick={() => run(false)}
          >
            {busy ? "Identificando cartas…" : "Previsualizar lista"}
          </button>
        ) : (
          <button
            className="button primary"
            disabled={busy || !name.trim()}
            onClick={() => run(true)}
          >
            {busy
              ? "Creando…"
              : method === "import"
                ? "Confirmar y crear"
                : "Crear mazo"}
          </button>
        )}
      </div>
    </DeckDialog>
  );
}
