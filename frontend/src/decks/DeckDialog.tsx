import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { lockBodyScroll } from "../components/scrollLock";
export default function DeckDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const releaseScroll = lockBodyScroll();
    ref.current?.showModal();
    return () => {
      releaseScroll();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      className="deck-dialog panel"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Cerrar ventana" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
