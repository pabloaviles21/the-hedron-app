export interface WantItem {
  automatic?: boolean;
  id: string;
  card_id: string;
  printing_id: string | null;
  name: string;
  image: string | null;
  quantity: number;
  finish: string;
  set_name: string;
  number: string;
  unit_price: number | null;
  total: number | null;
  price_updated_at: string | null;
}
export interface Want {
  id: string;
  name: string;
  notes: string;
  revision: number;
  updated_at: string;
  automatic: boolean;
  source_deck_id: string | null;
  source_deck_name: string | null;
  source_archived: boolean;
  items: WantItem[];
  copies: number;
  unknown_copies: number;
  partial: boolean;
  total: number | null;
  empty: boolean;
}
