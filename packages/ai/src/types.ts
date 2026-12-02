export interface CoachCard {
  name: string;
  qty: number;
  category: 'pokemon' | 'trainer' | 'energy';
  text: string;
  /** Papéis detectados (draw, search, gust, disruption, recovery, switch...). */
  roles?: string[];
  hp?: number | null;
  stage?: string | null;
  isAceSpec?: boolean;
  isRadiant?: boolean;
  isPrismStar?: boolean;
  isTera?: boolean;
}

export interface CoachSummary {
  total: number;
  pokemon: number;
  trainer: number;
  energy: number;
  basics: number;
  pOpeningBasic: number;
  pEnergyTurn2: number;
  roles: Record<string, number>;
  gaps: string[];
  evolution: Array<{ root: string; chain: Array<{ name: string; qty: number }> }>;
}

export type PlaybookTone = 'short' | 'tactical';

export interface CoachInput {
  cards: CoachCard[];
  summary: CoachSummary;
  tone: PlaybookTone;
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

export interface PlaybookResult {
  playbook: Playbook;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

export interface ImprovementInput {
  cards: CoachCard[];
  summary: CoachSummary;
  meta: {
    archetype: { name: string; share: number; overlap: number };
    missing: Array<{ name: string; avgQty: number }>;
    extra: Array<{ name: string; qty: number }>;
    top: Array<{ name: string; share: number }>;
    /** true quando o arquétipo foi detectado no próprio deck (fora do snapshot). */
    local?: boolean;
  } | null;
  /** Cartas que a IA pode sugerir (meta atual + deck), com seus papéis. */
  pool: Array<{ name: string; roles: string[]; isAceSpec: boolean; isTera?: boolean }>;
  /** Tipos de energia exigidos pelos ataques das cartas do deck (ex.: Fire, Lightning). */
  neededEnergyTypes: string[];
  /** Preferências do jogador (texto livre) que a IA deve respeitar. */
  instructions: string;
}

export interface ImprovementSwap {
  out: { name: string; qty: number };
  in: { name: string; qty: number };
  why: string;
}

export interface ImprovementPlan {
  summary: string;
  diagnosis: string[];
  swaps: ImprovementSwap[];
  notes: string[];
}

export interface ImprovementResult {
  plan: ImprovementPlan;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}
