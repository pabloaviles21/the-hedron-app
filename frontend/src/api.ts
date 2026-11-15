export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api" + path, init);
  } catch (error) {
    if (
      (error as Error)?.name === "AbortError" ||
      (error as Error)?.name === "TimeoutError"
    )
      throw error;
    throw new Error(
      "No se pudo conectar con The Hedron. Comprueba que la herramienta esté abierta y vuelve a intentarlo.",
    );
  }
  if (!response.ok) {
    let message = `Error ${response.status}`;
    try {
      const data = await response.json();
      message =
        typeof data.detail === "string"
          ? data.detail
          : JSON.stringify(data.detail);
    } catch {
      /* fallback HTTP status */
    }
    throw new Error(message);
  }
  return response.json();
}
export const money = (value: number | null) =>
  value === null
    ? "Sin precio"
    : new Intl.NumberFormat("es-ES", {
        style: "currency",
        currency: "EUR",
      }).format(value);
export const date = (value: string | null) =>
  value ? new Date(value).toLocaleString("es-ES") : "Todavía no disponible";
export const labels: Record<string, string> = {
  color_identity: "Identidad de color",
  colors: "Color de la carta",
  Creature: "Criatura",
  Instant: "Instantáneo",
  Sorcery: "Conjuro",
  Artifact: "Artefacto",
  Enchantment: "Encantamiento",
  Land: "Tierra",
  Battle: "Batalla",
  Legendary: "Legendario",
  Basic: "Básico",
  common: "Común",
  uncommon: "Infrecuente",
  rare: "Rara",
  mythic: "Mítica",
  nonfoil: "No foil",
  foil: "Foil",
  etched: "Etched",
  borderless: "Sin bordes · Borderless",
  extendedart: "Arte extendido · Extended art",
  showcase: "Showcase",
  full_art: "Arte completo · Full art",
  retro: "Marco retro",
  serialized: "Numerada · Serialized",
  legal: "Legal",
  not_legal: "No legal",
  banned: "Prohibida",
  restricted: "Restringida",
  full: "Completa",
  partial: "Parcial",
  manual: "Alta manual",
  removal: "Retirada manual",
  preview: "Previsualización",
  confirmed: "Confirmada",
};
