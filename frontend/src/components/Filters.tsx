import type { FilterOptions } from "../types";
import { labels } from "../api";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
export default function Filters({
  params,
  update,
  options,
  onClose,
}: {
  params: URLSearchParams;
  update: (key: string, value: string) => void;
  options?: FilterOptions;
  onClose?: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const [drawer, setDrawer] = useState(() => window.innerWidth <= 900);
  useEffect(() => {
    let frame = 0;
    const resize = () => {
      setDrawer(window.innerWidth <= 900);
      const node = panel.current;
      if (node) {
        const top = Math.max(16, node.getBoundingClientRect().top);
        node.style.setProperty(
          "--filter-panel-height",
          `${Math.max(0, window.innerHeight - top - 16)}px`,
        );
      }
    };
    const schedule = () => {
      if (!frame)
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          resize();
        });
    };
    resize();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement,
      overflow = document.body.style.overflow;
    if (drawer) {
      document.body.style.overflow = "hidden";
      panel.current?.querySelector("button")?.focus();
    }
    const key = (event: KeyboardEvent) => {
      if (document.querySelector(".modal")) return;
      if (event.key === "Escape") {
        onClose?.();
        return;
      }
      if (drawer && event.key === "Tab") {
        const nodes = panel.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]",
        );
        if (!nodes?.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      if (drawer) {
        document.body.style.overflow = overflow;
        if (previous?.isConnected) previous.focus();
        else
          document
            .querySelector<HTMLButtonElement>(
              '[aria-controls="collection-filters"]',
            )
            ?.focus();
      }
    };
  }, [drawer, onClose]);
  const select = (key: string, title: string, values: string[]) => (
    <label>
      {title}
      <select
        value={
          params.get(key) ||
          (key === "color_field"
            ? "color_identity"
            : key === "legality"
              ? "legal"
              : "")
        }
        onChange={(e) => update(key, e.target.value)}
      >
        {!["color_field", "legality"].includes(key) && (
          <option value="">Todos</option>
        )}
        {values.map((v) => (
          <option key={v} value={v}>
            {labels[v] || v}
          </option>
        ))}
      </select>
    </label>
  );
  const input = (key: string, title: string, type = "text") => (
    <label>
      {title}
      <input
        type={type}
        min={
          type === "number" &&
          !key.startsWith("power") &&
          !key.startsWith("toughness")
            ? 0
            : undefined
        }
        value={params.get(key) || ""}
        onChange={(e) => update(key, e.target.value)}
        placeholder="Cualquiera"
      />
    </label>
  );
  const range = (key: string, title: string) => (
    <fieldset>
      <legend>{title}</legend>
      <div className="range">
        {input(key + "_min", "Mín.", "number")}
        {input(key + "_max", "Máx.", "number")}
      </div>
    </fieldset>
  );
  const colors = params.get("colors") || "";
  return (
    <aside
      className="filters"
      id="collection-filters"
      ref={panel}
      role={drawer ? "dialog" : undefined}
      aria-modal={drawer ? true : undefined}
      aria-label="Filtros de colección"
    >
      <div className="filter-heading">
        <div>
          <h2>Filtros</h2>
          <span>Refina tu búsqueda</span>
        </div>
        {onClose && (
          <button aria-label="Cerrar filtros" onClick={onClose}>
            <X size={17} />
          </button>
        )}
      </div>
      <div className="filter-scroll">
        <fieldset>
          <legend>Colores</legend>
          {select("color_field", "Usar", ["color_identity", "colors"])}
          <div className="color-buttons">
            {["W", "U", "B", "R", "G", "C"].map((color, i) => (
              <button
                key={color}
                aria-label={
                  ["Blanco", "Azul", "Negro", "Rojo", "Verde", "Incoloro"][i]
                }
                aria-pressed={colors.includes(color)}
                className={`color color-${color} ${colors.includes(color) ? "active" : ""}`}
                onClick={() =>
                  update(
                    "colors",
                    colors.includes(color)
                      ? colors.replace(color, "")
                      : colors + color,
                  )
                }
              >
                {["☀", "◈", "☾", "◆", "♣", "◇"][i]}
              </button>
            ))}
          </div>
          <label>
            Coincidencia
            <select
              value={params.get("color_mode") || "exact"}
              onChange={(e) => update("color_mode", e.target.value)}
            >
              <option value="subset">
                Commander: contenida en la selección
              </option>
              <option value="exact">Exacta</option>
              <option value="any">Cualquiera</option>
              <option value="all">Todos los colores</option>
            </select>
          </label>
          <p className="filter-hint">
            {params.get("color_mode") === "subset"
              ? "El modo Commander permite identidades incoloras. Cambia a Exacta para ver solo los colores elegidos."
              : "Exacta muestra solo los colores elegidos. Para incluir incoloras junto a otros colores, usa Cualquiera y selecciona ◇."}
          </p>
        </fieldset>
        {range("mana", "Valor de maná")}
        {range("power", "Fuerza (criaturas)")}
        {range("toughness", "Resistencia (criaturas)")}
        <p className="filter-hint">
          Los valores variables, como *, no se incluyen en los rangos numéricos.
          En cartas de dos caras, ambos rangos deben coincidir en una misma cara
          de criatura.
        </p>
        <fieldset>
          <legend>Características</legend>
          {select("type", "Tipo", options?.types || [])}
          {select("subtype", "Subtipo", options?.subtypes || [])}
          {input("oracle", "Texto Oracle")}
          {select("rarity", "Rareza", options?.rarities || [])}
          {select("format", "Formato", options?.formats || [])}
          {params.get("format") &&
            select("legality", "Legalidad", [
              "legal",
              "not_legal",
              "banned",
              "restricted",
            ])}
        </fieldset>
        <fieldset>
          <legend>Impresión e inventario</legend>
          <label>
            Expansión
            <select
              value={params.get("set") || ""}
              onChange={(e) => update("set", e.target.value)}
            >
              <option value="">Todas las expansiones</option>
              {options?.sets.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code.toUpperCase()})
                </option>
              ))}
            </select>
          </label>
          {input("number", "Número de colección")}
          {select("folder", "Carpeta", options?.folders || [])}
          {select("language", "Idioma", options?.languages || [])}
          {select("finish", "Acabado", options?.finishes || [])}
          {select("treatment", "Tratamiento", [
            "borderless",
            "extendedart",
            "showcase",
            "full_art",
            "retro",
            "serialized",
          ])}
          {select("condition", "Condición", options?.conditions || [])}
        </fieldset>
        {range("copies", "Copias totales")}
        {range("price", "Precio unitario (€)")}
        {range("value", "Valor total (€)")}
        <label>
          Cartas sin precio
          <select
            value={params.get("unknown") || "include"}
            onChange={(e) => update("unknown", e.target.value)}
          >
            <option value="include">Incluir</option>
            <option value="exclude">Excluir</option>
            <option value="only">Solo sin precio</option>
          </select>
        </label>
      </div>
    </aside>
  );
}
