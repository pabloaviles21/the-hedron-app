import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCw,
  Trash2,
} from "lucide-react";
import { api, date, labels, money } from "../api";
import type { CardDetail, Copy } from "../types";
import RemoveCollectionCopies from "./RemoveCollectionCopies";
import { lockBodyScroll } from "./scrollLock";
import { CardImage } from "./CollectionCard";
import PrintingStack from "./PrintingStack";
import FavoriteButton from "./FavoriteButton";
export default function CardDetailModal({
  id,
  onClose,
  onPrevious,
  onNext,
  allowInventoryRemoval = false,
}: {
  id: string;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  allowInventoryRemoval?: boolean;
}) {
  const {
    data: card,
    isPending,
    error,
  } = useQuery({
    queryKey: ["card", id],
    queryFn: () => api<CardDetail>("/cards/" + encodeURIComponent(id)),
  });
  const [tab, setTab] = useState("Información"),
    [copyIndex, setCopyIndex] = useState(0),
    [back, setBack] = useState(false);
  const [removal, setRemoval] = useState<{
    card: CardDetail;
    copy: Copy | null;
  } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const preference = useMutation({
    mutationFn: (printing_id: string | null) =>
      api("/cards/" + encodeURIComponent(id) + "/preferred-printing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ printing_id }),
      }),
    onSuccess: () => {
      for (const key of [
        ["card", id],
        ["collection"],
        ["favorites"],
        ["stats"],
        ["deck-catalog"],
      ])
        client.invalidateQueries({ queryKey: key });
    },
  });
  useEffect(() => {
    const preferred =
      card?.copies.findIndex(
        (c) => c.printing_id === card.preferred_printing_id,
      ) ?? -1;
    setCopyIndex(preferred >= 0 ? preferred : 0);
    setBack(false);
  }, [id, card?.preferred_printing_id]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const releaseScroll = lockBodyScroll();
    panel.current?.focus();
    return () => {
      releaseScroll();
      previous?.focus();
    };
  }, []);
  useEffect(() => {
    setRemoval(null);
  }, [id]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (removal) return;
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const elements = panel.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],[tabindex="0"]',
        );
        if (!elements?.length) return;
        const first = elements[0],
          last = elements[elements.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === panel.current)
        ) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [onClose, removal]);
  const copy = card?.copies[copyIndex],
    faces = copy?.faces || card?.card_faces || [],
    printingCount = new Set(card?.copies.map((c) => c.printing_id)).size;
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={card?.name || "Detalle de carta"}
        className="modal"
      >
        <div className="modal-toolbar">
          <span>THE HEDRON · ARCHIVO DE COLECCIÓN</span>
          <div>
            <button
              aria-label="Carta anterior"
              onClick={onPrevious}
              disabled={!onPrevious}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="Carta siguiente"
              onClick={onNext}
              disabled={!onNext}
            >
              <ChevronRight />
            </button>
            <button aria-label="Cerrar" onClick={onClose}>
              <X />
            </button>
          </div>
        </div>
        {isPending ? (
          <div className="loading">Cargando carta…</div>
        ) : error ? (
          <p role="alert">{error.message}</p>
        ) : (
          card && (
            <div className="modal-body">
              <div className="modal-art">
                {card.copies.length ? (
                  <PrintingStack
                    copies={card.copies}
                    selectedIndex={copyIndex}
                    back={back}
                    onSelect={(index) => {
                      setCopyIndex(index);
                      setBack(false);
                    }}
                  />
                ) : (
                  <CardImage
                    src={
                      (back
                        ? faces[1]?.image_uris?.normal
                        : card.image_uris?.normal ||
                          faces[0]?.image_uris?.normal) || null
                    }
                    name={card.name}
                  />
                )}
                {faces[1]?.image_uris && (
                  <button onClick={() => setBack(!back)}>
                    <RotateCw size={16} /> Girar carta
                  </button>
                )}
                <small>
                  {!printingCount
                    ? "Carta de catálogo · sin inventario físico"
                    : printingCount > 1
                      ? `${printingCount} impresiones · pulsa un borde para descubrirla`
                      : "Una impresión de tu colección"}
                </small>
              </div>
              <div className="modal-info">
                <p className="eyebrow">
                  {copy?.set_name} · {copy?.set_code.toUpperCase()}
                </p>
                <div className="detail-title">
                  <h2>{card.name}</h2>
                  {card.copies.length > 0 && (
                    <FavoriteButton
                      id={id}
                      name={card.name}
                      favorite={card.favorite}
                    />
                  )}
                </div>
                {allowInventoryRemoval && card.copies.length > 0 && (
                  <button
                    className="text-button collection-remove-action"
                    disabled={!card.inventory_fingerprint}
                    onClick={() => setRemoval({ card, copy: null })}
                  >
                    <Trash2 size={14} />
                    Eliminar carta de mi colección
                  </button>
                )}
                {copy && printingCount > 1 && (
                  <div className="printing-preference">
                    <button
                      className="button"
                      disabled={
                        preference.isPending ||
                        card.preferred_printing_id === copy.printing_id
                      }
                      onClick={() => preference.mutate(copy.printing_id)}
                    >
                      {card.preferred_printing_id === copy.printing_id
                        ? "Impresión preferida"
                        : "Usar esta impresión como preferida"}
                    </button>
                    {card.preferred_printing_id && (
                      <button
                        className="text-button"
                        disabled={preference.isPending}
                        onClick={() => preference.mutate(null)}
                      >
                        Restablecer elección automática
                      </button>
                    )}
                    <small>Se mostrará en tu colección y en el carrusel.</small>
                    {preference.error && (
                      <p className="error" role="alert">
                        {preference.error.message}
                      </p>
                    )}
                  </div>
                )}
                <div className="tabs" role="tablist">
                  {["Información", "Mis copias", "Legalidades", "Mazos"].map(
                    (t) => (
                      <button
                        key={t}
                        role="tab"
                        aria-selected={tab === t}
                        onClick={() => setTab(t)}
                      >
                        {t}
                        {t === "Mazos" &&
                          !!card.decks?.length &&
                          ` (${new Set(card.decks.map((d) => d.id)).size})`}
                      </button>
                    ),
                  )}
                </div>
                <div role="tabpanel">
                  {tab === "Información" && (
                    <>
                      <div className="fact-row">
                        <span>
                          Valor de maná <b>{card.cmc}</b>
                        </span>
                        <span>
                          Identidad{" "}
                          <b>{card.color_identity.join(" · ") || "Incolora"}</b>
                        </span>
                      </div>
                      {(card.card_faces || [card]).map((face, i) => (
                        <section className="oracle" key={i}>
                          {card.card_faces && <h3>{face.name}</h3>}
                          <p className="mana">{face.mana_cost}</p>
                          <h4>{face.type_line}</h4>
                          <p>{face.oracle_text || "Sin texto Oracle."}</p>
                          {face.power !== undefined && (
                            <b>
                              {face.power} / {face.toughness}
                            </b>
                          )}
                          {face.loyalty && <b>Lealtad: {face.loyalty}</b>}
                        </section>
                      ))}
                      <a
                        className="external"
                        href={card.scryfall_uri}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ver en Scryfall <ExternalLink size={14} />
                      </a>
                    </>
                  )}
                  {tab === "Mis copias" && (
                    <div className="copies-list">
                      {!card.copies.length && (
                        <p className="muted">
                          No tienes copias físicas de esta carta. Puedes
                          incluirla virtualmente en tus mazos.
                        </p>
                      )}
                      {card.copies.map((c, index) => (
                        <div className="owned-copy-entry" key={c.id}>
                          <button
                            className={`copy-row ${copyIndex === index ? "selected" : ""}`}
                            onClick={() => {
                              setCopyIndex(index);
                              setBack(false);
                            }}
                          >
                            <div className="copy-thumb">
                              <CardImage src={c.image} name={c.set_name} />
                            </div>
                            <div>
                              <b>
                                {c.set_name} · #{c.number}
                              </b>
                              <p>
                                {c.quantity} copias · {c.language} ·{" "}
                                {c.condition} · {labels[c.finish] || c.finish}
                              </p>
                              <p>{c.folder}</p>
                              {!!c.reserved_quantity && (
                                <small>
                                  {c.reserved_quantity} copias reservadas en
                                  mazos
                                </small>
                              )}
                              <small>
                                {money(c.unit_price)} / unidad · total{" "}
                                {money(c.value)}
                              </small>
                              <small>Actualizado: {date(c.updated_at)}</small>
                            </div>
                          </button>
                          {allowInventoryRemoval && (
                            <button
                              className="text-button copy-remove"
                              aria-label={`Retirar copias ${c.set_code} ${c.number} ${c.id}`}
                              disabled={!card.inventory_fingerprint}
                              onClick={() => setRemoval({ card, copy: c })}
                            >
                              <Trash2 size={14} />
                              Retirar copias
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {tab === "Legalidades" && (
                    <div className="legalities">
                      {Object.entries(card.legalities).map(
                        ([format, status]) => (
                          <div key={format}>
                            <span>{format}</span>
                            <span className={`badge ${status}`}>
                              {labels[status] || status}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                  )}
                  {tab === "Mazos" && (
                    <div className="card-deck-usage">
                      {!card.decks?.length && (
                        <p className="muted">
                          Esta carta no está incluida en ningún mazo.
                        </p>
                      )}
                      {card.decks?.map((d) => (
                        <div className="card-deck-row" key={d.id + d.zone}>
                          <Link to={"/decks/" + d.id} onClick={onClose}>
                            {d.name}
                            {d.archived ? " · Archivado" : ""}
                          </Link>
                          <span>
                            {
                              (
                                {
                                  main: "Mazo principal",
                                  commander: "Comandante",
                                  side: "Sideboard",
                                  maybe: "Maybeboard",
                                } as Record<string, string>
                              )[d.zone]
                            }{" "}
                            · {d.quantity}{" "}
                            {d.quantity === 1
                              ? "copia en la lista"
                              : "copias en la lista"}
                          </span>
                          <small>
                            {d.assigned
                              ? `${d.assigned} copias físicas reservadas`
                              : "Sin copias físicas reservadas"}
                          </small>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        )}
      </div>
      {removal && (
        <RemoveCollectionCopies
          key={removal.copy?.id || "all"}
          card={removal.card}
          copy={removal.copy}
          onClose={() => setRemoval(null)}
          onRemoved={(remaining) => {
            setRemoval(null);
            setCopyIndex(0);
            if (!remaining) onClose();
            else panel.current?.focus();
          }}
        />
      )}
    </div>
  );
}
