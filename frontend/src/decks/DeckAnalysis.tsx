import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, money } from "../api";
import type { DeckDetail, Analysis, Validation } from "./types";
export default function DeckAnalysis({
  deck,
  onInspect,
}: {
  deck: DeckDetail;
  onInspect: (id: string) => void;
}) {
  const [lands, setLands] = useState(false);
  const { data, error } = useQuery({
    queryKey: ["deck-analysis", deck.id, deck.revision, lands],
    queryFn: () =>
      api<{ analysis: Analysis; validation: Validation }>(
        `/decks/${deck.id}/analysis?include_lands=${lands}`,
      ),
    initialData: !lands
      ? { analysis: deck.analysis, validation: deck.validation }
      : undefined,
  });
  if (error)
    return (
      <p className="error" role="alert">
        {error.message}
      </p>
    );
  if (!data) return <div className="loading">Leyendo el mazo…</div>;
  const a = data.analysis,
    v = data.validation,
    max = Math.max(1, ...Object.values(a.curve));
  return (
    <div className="deck-analysis">
      <div className="analysis-stats">
        {[
          ["Cartas", a.count],
          ["Maná medio", a.average_mana],
          ["Mediana", a.median_mana],
          ["Tierras", a.lands],
          ["Valor estimado", money(a.value)],
          ["Copias faltantes", a.missing],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p className="muted">
        Las tierras básicas no cuentan como faltantes ni para su coste
        pendiente.
        {!!a.basic_missing &&
          ` Hay ${a.basic_missing} básicas sin stock físico registrado; no impiden considerar completo el mazo.`}{" "}
        Las reservas y el estado Montado se gestionan por separado.
      </p>
      <section className="panel">
        <div className="section-heading">
          <h2>Curva de maná</h2>
          <label className="radio-row">
            <input
              type="checkbox"
              checked={lands}
              onChange={(e) => setLands(e.target.checked)}
            />
            Incluir tierras
          </label>
        </div>
        <svg
          className="mana-chart"
          viewBox="0 0 600 190"
          role="img"
          aria-label="Curva de maná del mazo"
        >
          {Object.entries(a.curve).map(([label, count], index) => {
            const h = (count / max) * 140;
            return (
              <g key={label}>
                <rect
                  x={index * 73 + 17}
                  y={155 - h}
                  width={42}
                  height={Math.max(h, 1)}
                  rx={3}
                />
                <text
                  x={index * 73 + 38}
                  y={Math.max(12, 148 - h)}
                  textAnchor="middle"
                >
                  {count}
                </text>
                <text x={index * 73 + 38} y={179} textAnchor="middle">
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
        <p className="muted">
          Promedio y mediana ponderados por cantidad. Las tierras se excluyen
          por defecto.
        </p>
      </section>
      <div className="analysis-columns">
        <section className="panel">
          <h2>Tipos de carta</h2>
          {Object.entries(a.types).map(([type, count]) => (
            <div className="analysis-bar" key={type}>
              <span>{type}</span>
              <div>
                <i
                  style={{
                    width:
                      Math.min(100, (count / Math.max(1, a.count)) * 100) + "%",
                  }}
                />
              </div>
              <b>{count}</b>
            </div>
          ))}
          <small>
            Una carta con varios tipos participa en cada uno de ellos.
          </small>
        </section>
        <section className="panel">
          <h2>Colores e identidad</h2>
          <h3>Color de las cartas</h3>
          <div className="analysis-colors">
            {Object.entries(a.colors).map(([c, n]) => (
              <span className={`color color-${c}`} key={c} title={c}>
                {c} · {n}
              </span>
            ))}
          </div>
          <h3>Identidad de color</h3>
          <div className="analysis-colors">
            {Object.entries(a.identity).map(([c, n]) => (
              <span className={`color color-${c}`} key={c}>
                {c} · {n}
              </span>
            ))}
          </div>
        </section>
      </div>
      <section className="panel">
        <h2>Tu colección y el coste pendiente</h2>
        <div className="analysis-cost">
          <span>
            Valor estimado poseído <b>{money(a.owned_value)}</b>
          </span>
          <span>
            Coste de copias faltantes <b>{money(a.missing_value)}</b>
          </span>
          <span>
            Copias en otros mazos <b>{a.assigned_elsewhere}</b>
          </span>
        </div>
        <p className="muted">
          Precios orientativos de las impresiones preferidas o de referencia en
          caché.{" "}
          {a.unknown_prices > 0
            ? `Valoración parcial: ${a.unknown_prices} copias sin precio conocido.`
            : "No incluyen ajustes por condición o idioma."}{" "}
          Las cartas asignadas a otro mazo siguen siendo tuyas y no se cuentan
          como compras faltantes.
        </p>
      </section>
      <section className={`panel deck-validation ${v.status}`}>
        <h2>
          Construcción y legalidad{" "}
          <span className="badge">
            {v.status === "valid"
              ? "Sin errores detectados"
              : v.status === "review"
                ? "Revisión necesaria"
                : "Lista por revisar"}
          </span>
        </h2>
        {[...v.errors, ...v.warnings].map((issue, index) => (
          <p
            key={index}
            className={
              index < v.errors.length
                ? "validation-error"
                : "validation-warning"
            }
          >
            {issue.message}
            {issue.card_id && (
              <button
                className="text-button"
                onClick={() => onInspect(issue.card_id!)}
              >
                Ver carta
              </button>
            )}
          </p>
        ))}
        {!v.errors.length && !v.warnings.length && (
          <p>
            La lista cumple las comprobaciones implementadas para este formato.
          </p>
        )}
        <small>
          {v.rules_source}. Las legalidades guardadas pueden requerir
          actualización.
        </small>
      </section>
    </div>
  );
}
