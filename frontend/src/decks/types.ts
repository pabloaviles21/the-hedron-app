export type Zone = "commander" | "main" | "side" | "maybe";
export interface Stock {
  owned: number;
  free: number;
  available: number;
  assigned_here: number;
  assigned_other: number;
}
export interface DeckCard {
  card_id: string;
  name: string;
  cmc: number;
  image: string | null;
  printing_id: string | null;
  type_line: string;
  types: string[];
  primary_type: string;
  colors: string[];
  identity: string[];
  price: number | null;
  stock: Stock;
  is_basic?: boolean;
  copy_limit?: number | null;
  copy_limit_unknown?: boolean;
  data: Record<string, unknown>;
}
export interface DeckEntry extends DeckCard {
  replacement_card_id?: string | null;
  id: string;
  zone: Zone;
  quantity: number;
  category: string;
  needed: number;
  missing: number;
  blocked: number;
  pending: number;
}
export interface EntryInput {
  replacement_card_id?: string | null;
  card_id: string;
  zone: Zone;
  quantity: number;
  printing_id: string | null;
  category: string;
}
export interface Validation {
  status: "valid" | "invalid" | "review";
  errors: { code: string; message: string; card_id?: string }[];
  warnings: { code: string; message: string; card_id?: string }[];
  identity: string[];
  count: number;
  sideboard: number;
  rules_source: string;
}
export interface Analysis {
  basic_missing?: number;
  count: number;
  lands: number;
  average_mana: number;
  median_mana: number;
  curve: Record<string, number>;
  types: Record<string, number>;
  colors: Record<string, number>;
  identity: Record<string, number>;
  value: number | null;
  owned_value: number;
  missing_value: number;
  unknown_prices: number;
  missing: number;
  assigned_elsewhere: number;
  include_lands: boolean;
}
export interface Allocation {
  id: string;
  entry_id: string;
  card_id: string;
  item_id: number;
  quantity: number;
  owned_quantity: number;
  printing_id: string;
  set_name: string;
  number: string;
  language: string;
  condition: string;
  finish: string;
  folder: string;
  image: string | null;
  name: string;
  zone: Zone;
  conflict: boolean;
}
export interface DeckDetail {
  id: string;
  name: string;
  format: string;
  description: string;
  status: string;
  stored_status: "draft" | "building" | "assembled";
  archived: boolean;
  cover_id: string | null;
  cover_image: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
  settings: Record<string, string | number>;
  entries: DeckEntry[];
  allocations: Allocation[];
  physical_conflict: boolean;
  complete_allocation: boolean;
  collection_complete: boolean;
  want_list_id?: string | null;
  validation: Validation;
  analysis: Analysis;
  main_count: number;
  required: number;
  owned_count: number;
  availability_percent: number;
}
export interface DeckDraft {
  name: string;
  format: string;
  description: string;
  status: "draft" | "building" | "assembled";
  cover_id: string | null;
  entries: EntryInput[];
  settings: Record<string, string | number>;
}
export interface Format {
  id: string;
  name: string;
  minimum: number;
  maximum: number | null;
  sideboard: number | null;
  copies: number | null;
  commanders: boolean;
}
export interface PhysicalOption {
  item_id: number;
  card_id: string;
  printing_id: string;
  image: string | null;
  set_name: string;
  number: string;
  quantity: number;
  free_for_deck: number;
  language: string;
  finish: string;
  condition: string;
  folder: string;
}
export interface ListPreview {
  token: string;
  can_confirm: boolean;
  rows: number;
  copies: number;
  entries: (EntryInput & { name: string })[];
  errors: {
    line: number;
    name?: string;
    error: string;
    choices?: { id: string; name: string }[];
  }[];
}
export const zones: Record<Zone, string> = {
  commander: "Comandante",
  main: "Mazo principal",
  side: "Sideboard",
  maybe: "Maybeboard",
};
export const states: Record<string, string> = {
  draft: "Borrador",
  building: "En construcción",
  assembled: "Montado",
  conflict: "Revisar asignaciones",
};
export function draftOf(deck: DeckDetail): DeckDraft {
  return {
    name: deck.name,
    format: deck.format,
    description: deck.description,
    status: deck.stored_status,
    cover_id: deck.cover_id,
    settings: deck.settings,
    entries: deck.entries.map(
      ({
        card_id,
        zone,
        quantity,
        printing_id,
        category,
        replacement_card_id,
      }) => ({
        card_id,
        zone,
        quantity,
        printing_id,
        category,
        replacement_card_id: replacement_card_id || null,
      }),
    ),
  };
}
