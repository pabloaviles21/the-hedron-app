import { Layers3, ImageOff } from "lucide-react";
import type { CollectionCardData } from "../types";
import { money } from "../api";
import FavoriteButton from "./FavoriteButton";
export function CardImage({ src, name }: { src: string | null; name: string }) {
  return (
    <div className="card-image">
      {src ? (
        <img
          key={src}
          src={src}
          alt={name}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = "none";
            e.currentTarget.parentElement?.classList.add("image-failed");
          }}
        />
      ) : null}
      <div className="image-placeholder">
        <ImageOff size={28} />
        <span>{name}</span>
      </div>
    </div>
  );
}
export default function CollectionCard({
  card,
  onClick,
}: {
  card: CollectionCardData;
  onClick: () => void;
}) {
  return (
    <article className="collection-card">
      <button
        className="card-open"
        onClick={onClick}
        aria-label={`Ver ${card.name}`}
      >
        <div className="art">
          <CardImage src={card.image} name={card.name} />
          <span className="quantity">×{card.copies}</span>
        </div>
        <div className="card-caption">
          <h3 title={card.name}>{card.name}</h3>
          <div className="card-meta">
            <span>
              <Layers3 size={12} /> {card.printings}{" "}
              {card.printings === 1 ? "impresión" : "impresiones"}
            </span>
            <strong>{money(card.value)}</strong>
          </div>
          {card.unpriced > 0 && (
            <small>
              {card.value === null
                ? "Valor desconocido"
                : `Valor parcial · ${card.unpriced} sin precio`}
            </small>
          )}
          {card.matched !== card.copies && (
            <small className="accent">{card.matched} copias coinciden</small>
          )}
        </div>
      </button>
      <FavoriteButton
        id={card.id}
        name={card.name}
        favorite={card.favorite}
        className="card-favorite"
      />
    </article>
  );
}
