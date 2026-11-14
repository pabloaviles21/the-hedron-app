import type { CSSProperties } from "react";
import type { Copy } from "../types";
import { CardImage } from "./CollectionCard";
export default function PrintingStack({
  copies,
  selectedIndex,
  back,
  onSelect,
}: {
  copies: Copy[];
  selectedIndex: number;
  back: boolean;
  onSelect: (index: number) => void;
}) {
  const selected = copies[selectedIndex] || copies[0];
  if (!selected) return null;
  const distinct = [
    ...new Map(
      copies.map((copy, index) => [copy.printing_id, { copy, index }]),
    ).values(),
  ];
  const layers = [
    { copy: selected, index: selectedIndex },
    ...distinct.filter(
      (item) => item.copy.printing_id !== selected.printing_id,
    ),
  ];
  return (
    <div
      className={`printing-stack ${layers.length === 1 ? "single-printing" : ""}`}
      role="group"
      aria-label="Impresiones de tu colección apiladas"
    >
      {layers.map(({ copy, index }, layer) => {
        const src =
          layer === 0 && back
            ? copy.faces[1]?.image_uris?.normal || copy.image
            : copy.image;
        return (
          <button
            type="button"
            key={copy.printing_id}
            className={`stack-card ${layer === 0 ? "front-printing" : ""}`}
            style={
              {
                "--layer-x": `${layers.length === 1 ? 0 : (layer * 18) / (layers.length - 1)}%`,
                "--layer-turn": `${Math.min(layer, 6) * 0.45}deg`,
                zIndex: layers.length - layer,
              } as CSSProperties
            }
            aria-label={`Ver impresión ${copy.set_name} ${copy.set_code.toUpperCase()} #${copy.number}`}
            aria-pressed={layer === 0}
            onClick={() => onSelect(index)}
          >
            <CardImage src={src} name={`${copy.set_name} · ${copy.number}`} />
          </button>
        );
      })}
    </div>
  );
}
