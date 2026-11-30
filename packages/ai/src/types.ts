export interface CoachCard {
  name: string;
  qty: number;
  category: 'pokemon' | 'trainer' | 'energy';
  text: string;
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
