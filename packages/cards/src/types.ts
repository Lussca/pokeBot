/** Tipos crus da API TCGdex (v2) — só os campos que usamos. */

export interface CardBrief {
  id: string;
  localId: string;
  name: string;
  image?: string;
}

export interface SetBrief {
  id: string;
  name: string;
  cardCount?: { total?: number; official?: number };
  releaseDate?: string;
}

export interface SetDetail extends SetBrief {
  serie?: { id: string; name: string };
  abbreviation?: { official?: string };
  cards?: CardBrief[];
}

export interface RawAttack {
  name: string;
  cost?: string[];
  damage?: string | number;
  effect?: string;
}

export interface RawAbility {
  name: string;
  effect?: string;
  type?: string;
}

export interface RawPricingEntry {
  updated?: string;
  unit?: string;
  avg?: number;
  low?: number;
  trend?: number;
  avg1?: number;
  avg7?: number;
  avg30?: number;
  [key: string]: unknown;
}

export interface RawTcgplayerPrice {
  productId?: number;
  lowPrice?: number | null;
  midPrice?: number | null;
  highPrice?: number | null;
  marketPrice?: number | null;
  directLowPrice?: number | null;
}

export interface RawVariant {
  type?: string;
  variantId?: string;
  pricing?: {
    cardmarket?: RawPricingEntry;
    tcgplayer?: RawPricingEntry & Record<string, unknown>;
  };
}

export interface RawCard {
  id: string;
  localId?: string;
  name: string;
  category?: 'Pokemon' | 'Trainer' | 'Energy' | string;
  trainerType?: string;
  energyType?: string;
  stage?: string;
  evolveFrom?: string;
  suffix?: string;
  hp?: number | string;
  types?: string[];
  retreat?: number;
  attacks?: RawAttack[];
  abilities?: RawAbility[];
  effect?: string;
  rules?: string[];
  regulationMark?: string;
  legal?: { standard?: boolean; expanded?: boolean };
  rarity?: string;
  image?: string;
  set?: { id: string; name: string };
  variants_detailed?: RawVariant[];
  updated?: string;
}

export type CardCategory = 'pokemon' | 'trainer' | 'energy';

export type CardRole =
  | 'draw'
  | 'search'
  | 'gust'
  | 'switch'
  | 'recovery'
  | 'acceleration'
  | 'disruption'
  | 'stadium'
  | 'tool'
  | 'attacker'
  | 'ability'
  | 'enabler';

export interface NormalizedCard {
  id: string;
  name: string;
  namePt: string | null;
  localId: string | null;
  setId: string | null;
  setName: string | null;
  setCode: string | null;
  serieId: string | null;
  category: CardCategory;
  trainerType: string | null;
  energyType: string | null;
  stage: string | null;
  evolvesFrom: string | null;
  suffix: string | null;
  hp: number | null;
  retreat: number | null;
  types: string[];
  attacks: RawAttack[];
  abilities: RawAbility[];
  effect: string | null;
  rules: string[];
  regulationMark: string | null;
  standard: boolean;
  standardInferred: boolean;
  expanded: boolean;
  rarity: string | null;
  imageBase: string | null;
  releaseDate: string | null;
  /** Texto agregado (efeitos + ataques + regras) para busca e detecção de papéis. */
  text: string;
  updatedAt: string | null;
}

export type PriceSource = 'cardmarket' | 'tcgplayer';

export interface PriceRow {
  cardId: string;
  source: PriceSource;
  variant: string;
  currency: string;
  low: number | null;
  trend: number | null;
  avg: number | null;
  updatedAt: string | null;
}
