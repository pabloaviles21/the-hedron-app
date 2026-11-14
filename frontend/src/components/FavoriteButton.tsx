import { Star } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
export default function FavoriteButton({
  id,
  name,
  favorite = false,
  className = "",
}: {
  id: string;
  name: string;
  favorite?: boolean;
  className?: string;
}) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      api<{ favorite: boolean }>(
        "/cards/" + encodeURIComponent(id) + "/favorite",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ favorite: !favorite }),
        },
      ),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["collection"] });
      client.invalidateQueries({ queryKey: ["card", id] });
      client.invalidateQueries({ queryKey: ["favorites"] });
    },
  });
  return (
    <span className={`favorite-control ${className}`}>
      <button
        type="button"
        className={`favorite-button ${favorite ? "is-favorite" : ""}`}
        aria-label={`${favorite ? "Quitar de" : "Añadir a"} favoritas: ${name}`}
        aria-pressed={favorite}
        disabled={mutation.isPending}
        title={favorite ? "Quitar de favoritas" : "Guardar en favoritas"}
        onClick={() => mutation.mutate()}
      >
        <Star size={17} fill={favorite ? "currentColor" : "none"} />
      </button>
      {mutation.error && (
        <span className="favorite-error" role="alert">
          {mutation.error.message}
        </span>
      )}
    </span>
  );
}
