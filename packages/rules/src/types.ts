export type CardCategory = 'pokemon' | 'trainer' | 'energy';

export interface DeckEntry {
  qty: number;
  name: string;
  setCode: string | null;
  localId: string | null;
  section: CardCategory | 'unknown';
  line: string;
}

export interface DeckList {
  entries: DeckEntry[];
  declaredTotal: number | null;
  raw: string;
  warnings: string[];
}

/** Dados mínimos de uma carta para validação (vindos do banco ou de fixture). */
export interface CardInfo {
  id: string;
  name: string;
  category: CardCategory;
  stage: string | null;
  evolvesFrom?: string | null;
  isBasicEnergy: boolean;
  isAceSpec: boolean;
  isRadiant: boolean;
  isPrismStar: boolean;
  standard: boolean;
  standardInferred?: boolean;
  regulationMark: string | null;
  setCode?: string | null;
  localId?: string | null;
}

export interface ResolvedEntry extends DeckEntry {
  card: CardInfo | null;
}

export type IssueLevel = 'error' | 'warning';

export interface DeckIssue {
  code: string;
  level: IssueLevel;
  message: string;
  cards?: string[];
}

export interface DeckCounts {
  total: number;
  pokemon: number;
  trainer: number;
  energy: number;
}

export interface ValidationResult {
  ok: boolean;
  counts: DeckCounts;
  issues: DeckIssue[];
  entries: ResolvedEntry[];
}
