import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Star } from "lucide-react";
import { api } from "./api";
import type { CollectionResult } from "./types";
import CardDetailModal from "./components/CardDetailModal";
import HedronMark from "./components/HedronMark";
import FavoritesCarousel from "./components/FavoritesCarousel";

export default function Dashboard() {
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isPending, error } = useQuery({
    queryKey: ["favorites"],
    queryFn: () => api<CollectionResult>(`/favorites?page=1&page_size=12`),
  });
  const total = data?.total || 0;
  return (
    <div className="hedron-home">
      <div className="home-intro">
        <div className="empty-relic home-relic" aria-hidden="true">
          <div className="relic-ring" />
          <HedronMark />
          <span className="relic-star">✧</span>
        </div>
        <h1>The Hedron</h1>
        <div className="arcane-divider" aria-hidden="true">
          <span />◇<span />
        </div>
      </div>
      {isPending ? (
        <div className="sanctum-loading" role="status">
          <HedronMark />
          <span>Despertando el santuario…</span>
        </div>
      ) : error ? (
        <div className="empty" role="alert">
          <h2>El archivo no responde</h2>
          <p>{error.message}</p>
        </div>
      ) : total > 0 ? (
        <FavoritesCarousel
          cards={data!.items}
          onOpen={setSelected}
          modalOpen={selected !== null}
        />
      ) : (
        <section className="empty-sanctum">
          <p className="eyebrow">TU HISTORIA AÚN SE ESTÁ ESCRIBIENDO</p>
          <h2>Hay cartas que se quedan contigo.</h2>
          <p>
            Márcalas con una estrella en tu colección.
            <br />
            Aquí encontrarán su lugar, suspendidas entre mundos.
          </p>
          <span className="favorite-invitation">
            <Star size={14} /> Tus favoritas darán vida a este santuario
          </span>
        </section>
      )}
      {selected && (
        <CardDetailModal id={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
