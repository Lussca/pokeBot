export type Category = 'pokemon' | 'trainer' | 'energy';

export interface SearchCard {
  id: string;
  name: string;
  namePt: string | null;
  image: string | null;
  setCode: string | null;
  localId: string | null;
  setName: string | null;
  category: Category;
  trainerType: string | null;
  stage: string | null;
  regulationMark: string | null;
  standard: boolean;
  usd: number | null;
  eur: number | null;
  printings: number;
}

export interface SearchResponse {
  items: SearchCard[];
  total: number;
}

export interface Printing {
  id: string;
  name: string;
  namePt: string | null;
  image: string | null;
  setCode: string | null;
  localId: string | null;
  setName: string | null;
  category: Category;
  regulationMark: string | null;
  standard: boolean;
  standardInferred: boolean;
  rarity: string | null;
  usd: number | null;
  eur: number | null;
  /** Mesma carta (nome + efeito) da impressão escolhida. */
  sameCard?: boolean;
  /** Alguma impressão desta carta (mesmo efeito) é Standard. */
  cardLegal?: boolean;
}

export interface DeckEntryInput {
  qty: number;
  name: string;
  setCode?: string | null;
  localId?: string | null;
  section?: Category | 'unknown';
}

export interface ResolvedCardView {
  qty: number;
  name: string;
  setCode: string | null;
  localId: string | null;
  cardId: string | null;
  image: string | null;
  category: Category | null;
  trainerType: string | null;
  stage: string | null;
  standard: boolean;
  isBasicEnergy: boolean;
  resolved: boolean;
  usd: number | null;
  eur: number | null;
}

export interface DeckIssueView {
  code: string;
  level: 'error' | 'warning';
  message: string;
  cards?: string[];
}

export interface ReportView {
  counts: { total: number; pokemon: number; trainer: number; energy: number };
  legality: { ok: boolean; issues: DeckIssueView[] };
  consistency: {
    basics: number;
    pOpeningBasic: number;
    expectedMulligans: number;
    energy: number;
    pEnergyTurn2: number;
    keyCards: Array<{ name: string; copies: number; pByTurn3: number }>;
  };
  roles: { counts: Record<string, number>; gaps: string[] };
  evolution: Array<{ root: string; chain: Array<{ name: string; qty: number }> }>;
  price: {
    eur: { total: number; missing: string[] };
    usd: { total: number; missing: string[] };
    top: Array<{ name: string; currency: string; unit: number; qty: number }>;
  };
  warnings: string[];
}

export interface AnalyzeResponse {
  entries: ResolvedCardView[];
  report: ReportView;
  meta?: MetaView;
}

export interface MetaView {
  capturedAt: string | null;
  match: {
    archetype: { id: number; name: string; share: number };
    source: 'meta' | 'deck';
    overlap: number;
    missing: Array<{ name: string; avgQty: number }>;
    extra: Array<{ name: string; qty: number }>;
  } | null;
  top: Array<{ id: number; name: string; share: number }>;
}

export interface Playbook {
  gameplan: string;
  turns: Array<{ turn: number; goal: string }>;
  mulligan: string;
  searchTargets: Array<{ card: string; get: string[] }>;
  prizeMap: string[];
  strategy: { ahead: string; behind: string };
  matchups: Array<{ archetype: string; approach: string }>;
  combos: Array<{ name: string; steps: string[] }>;
  commonMistakes: string[];
  keyCards: Array<{ name: string; why: string }>;
}

export type PlaybookTone = 'short' | 'tactical';

export interface CoachResponse {
  playbook: Playbook;
  cached: boolean;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

export interface ImprovementPlan {
  summary: string;
  diagnosis: string[];
  swaps: Array<{
    out: { name: string; qty: number };
    in: { name: string; qty: number };
    why: string;
    /** Texto oficial da carta que entra (para conferência). */
    inText?: string;
    inRoles?: string[];
  }>;
  notes: string[];
}

export interface ImproveResponse {
  plan: ImprovementPlan;
  cached: boolean;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  archetype: { id: number; name: string; share: number } | null;
  archetypeSource: 'meta' | 'deck' | null;
  overlap: number;
}
