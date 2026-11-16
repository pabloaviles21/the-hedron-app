export interface CollectionCardData {
  favorite?: boolean;
  id: string;
  name: string;
  cmc: number;
  copies: number;
  printings: number;
  value: number | null;
  unpriced: number;
  price: number | null;
  matched: number;
  image: string | null;
}
export interface CollectionResult {
  items: CollectionCardData[];
  total: number;
  page: number;
  page_size: number;
}
export interface Face {
  name: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  image_uris?: { normal: string };
}
export interface Copy {
  reserved_quantity?: number;
  reserved_decks?: { id: string; name: string; quantity: number }[];
  id: number;
  printing_id: string;
  quantity: number;
  language: string;
  condition: string;
  finish: string;
  folder: string;
  set_code: string;
  set_name: string;
  number: string;
  rarity: string;
  image: string | null;
  faces: Face[];
  unit_price: number | null;
  value: number | null;
  updated_at: string;
}
export interface CardDetail extends Face {
  inventory_fingerprint?: string;
  preferred_printing_id?: string | null;
  decks?: {
    id: string;
    name: string;
    zone: string;
    quantity: number;
    assigned: number;
    archived: boolean;
  }[];
  favorite?: boolean;
  id: string;
  cmc: number;
  color_identity: string[];
  legalities: Record<string, string>;
  scryfall_uri: string;
  card_faces?: Face[];
  copies: Copy[];
}
export interface FilterOptions {
  folders: string[];
  languages: string[];
  conditions: string[];
  finishes: string[];
  sets: { code: string; name: string }[];
  types: string[];
  subtypes: string[];
  formats: string[];
  rarities: string[];
}
export interface ImportPreview {
  manual_overlaps?: {
    item_id: number;
    name: string;
    manual_quantity: number;
    csv_quantity: number;
    language: string;
    folder: string;
    finish: string;
    condition: string;
    matches: {
      language: string;
      folder: string;
      finish: string;
      condition: string;
      quantity: number;
    }[];
  }[];
  preserved_manual_copies?: number;
  preserved_manual_records?: number;
  resolution?: {
    unique_ids: number;
    cached: number;
    downloaded: number;
    requests: number;
    cache_only: boolean;
  };
  id: string;
  recognized_rows: number;
  recognized_copies: number;
  new_copies: number;
  removed_copies: number;
  modified_quantities: number;
  errors: { line: number; error: string }[];
  unresolved: { line: number; name: string; error: string }[];
  excluded: { line: number; folder: string; name: string }[];
  columns: string[];
  mapping: Record<string, string | null>;
  folders: string[];
  can_confirm: boolean;
}
