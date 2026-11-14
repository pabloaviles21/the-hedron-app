import { useEffect, useRef, useState } from "react";
import { Pause, Play, ExternalLink } from "lucide-react";
import type { CollectionCardData } from "../types";
import HedronMark from "./HedronMark";
import { CardImage } from "./CollectionCard";

const TAU = Math.PI * 2;
export function orbitPosition(
  index: number,
  count: number,
  phase: number,
  width: number,
) {
  if (count === 1)
    return {
      x: 0,
      y: Math.sin(phase) * 7,
      z: 0,
      scale: 1,
      turn: Math.sin(phase) * 9,
      tilt: 0,
      depth: 1,
    };
  const angle = (index * TAU) / count - phase;
  const depth = Math.cos(angle);
  const radius = Math.max(85, Math.min(330, (width - 190) / 2));
  return {
    x: Math.sin(angle) * radius,
    y: (1 - depth) * 25,
    z: depth * 125,
    scale: 0.69 + (depth + 1) * 0.155,
    turn: -Math.sin(angle) * 22,
    tilt: Math.sin(angle) * 3,
    depth,
  };
}
export default function FavoritesCarousel({
  cards,
  onOpen,
  modalOpen = false,
}: {
  cards: CollectionCardData[];
  onOpen: (id: string) => void;
  modalOpen?: boolean;
}) {
  const [paused, setPaused] = useState(false),
    [reduced, setReduced] = useState(false),
    [overrideMotion, setOverrideMotion] = useState(false),
    [hidden, setHidden] = useState(document.hidden),
    [active, setActive] = useState(0);
  const orbit = useRef<HTMLDivElement>(null),
    phase = useRef(0),
    nearest = useRef(0);
  const stopped = paused || (reduced && !overrideMotion) || hidden || modalOpen;
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(preference.matches);
    const changed = () => {
      setReduced(preference.matches);
      setOverrideMotion(false);
    };
    const visibility = () => setHidden(document.hidden);
    preference.addEventListener("change", changed);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      preference.removeEventListener("change", changed);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    const node = orbit.current;
    if (!node || !cards.length) return;
    let frame = 0,
      last: number | null = null,
      width = node.clientWidth || 700;
    const draw = () => {
      let closest = 0,
        front = -Infinity;
      Array.from(node.children).forEach((child, index) => {
        const item = child as HTMLElement;
        const p = orbitPosition(index, cards.length, phase.current, width);
        item.style.transform = `translateX(calc(-50% + ${p.x}px)) translateY(${p.y}px) translateZ(${p.z}px) rotateY(${p.turn}deg) rotateZ(${p.tilt}deg) scale(${p.scale})`;
        item.style.zIndex = String(Math.round((p.depth + 1) * 100));
        item.style.filter = `brightness(${0.7 + (p.depth + 1) * 0.15})`;
        if (p.depth > front) {
          front = p.depth;
          closest = index;
        }
      });
      Array.from(node.children).forEach((child, index) =>
        child.classList.toggle("in-focus", index === closest),
      );
      if (nearest.current !== closest) {
        nearest.current = closest;
        setActive(closest);
      }
    };
    const resize = () => {
      width = node.clientWidth || 700;
      draw();
    };
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(node);
    window.addEventListener("resize", resize);
    draw();
    const tick = (time: number) => {
      if (last !== null)
        phase.current =
          (phase.current +
            (Math.min(time - last, 80) * TAU) /
              (Math.max(28, cards.length * 5.5) * 1000)) %
          TAU;
      last = time;
      draw();
      frame = window.requestAnimationFrame(tick);
    };
    if (!stopped) frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [cards, stopped]);
  const current = cards[active] || cards[0];
  return (
    <section
      className={`favorites-sanctum continuous-orbit ${stopped ? "is-still" : ""}`}
      aria-label="Carrusel de cartas favoritas"
      data-motion={stopped ? "paused" : "running"}
    >
      <div className="summoning-sigil" aria-hidden="true">
        <span />
        <span />
        <span />
        <HedronMark />
      </div>
      <div className="favorites-orbit" ref={orbit}>
        {cards.map((card) => (
          <div className="orbit-card" key={card.id}>
            <button
              className="levitating-card"
              aria-label={`Ver favorita ${card.name}`}
              onClick={() => onOpen(card.id)}
            >
              <CardImage src={card.image} name={card.name} />
            </button>
          </div>
        ))}
      </div>
      <div className="carousel-caption" aria-live={stopped ? "polite" : "off"}>
        <span className="eyebrow">DEL CORAZÓN DE TU COLECCIÓN</span>
        <h2>{current?.name}</h2>
        <p>Algunas cartas nunca dejan de sorprenderte.</p>
      </div>
      <div className="carousel-controls">
        <button
          className="carousel-pause"
          aria-label={stopped ? "Reanudar carrusel" : "Pausar carrusel"}
          aria-pressed={stopped}
          onClick={() => {
            if (stopped) {
              setPaused(false);
              setOverrideMotion(true);
            } else setPaused(true);
          }}
        >
          {stopped ? <Play size={14} /> : <Pause size={14} />}
        </button>
        <button
          className="open-orbit-card"
          onClick={() => current && onOpen(current.id)}
          aria-label="Abrir carta en primer plano"
        >
          Ver carta <ExternalLink size={12} />
        </button>
      </div>
    </section>
  );
}
