import type {
  CardInfo,
  DeckCounts,
  DeckIssue,
  ResolvedEntry,
  ValidationResult,
} from './types.ts';

export const DECK_SIZE = 60;
export const MAX_COPIES = 4;

export interface ValidateOptions {
  format?: 'standard';
  /** Exige que todas as cartas estejam marcadas como Standard. */
  requireStandard?: boolean;
}

export function normalizeCardName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

interface NameGroup {
  qty: number;
  original: string;
  basicEnergy: boolean;
  prismStar: boolean;
}

function countBy(entries: readonly ResolvedEntry[]): DeckCounts {
  const counts: DeckCounts = { total: 0, pokemon: 0, trainer: 0, energy: 0 };
  for (const entry of entries) {
    counts.total += entry.qty;
    if (!entry.card) continue;
    if (entry.card.category === 'pokemon') counts.pokemon += entry.qty;
    else if (entry.card.category === 'trainer') counts.trainer += entry.qty;
    else counts.energy += entry.qty;
  }
  return counts;
}

/**
 * Valida uma lista resolvida contra as regras estruturais de construção.
 * Não simula efeitos de carta.
 */
export function validateDeck(
  entries: readonly ResolvedEntry[],
  options: ValidateOptions = {},
): ValidationResult {
  const format = options.format ?? 'standard';
  const requireStandard = options.requireStandard ?? format === 'standard';
  const issues: DeckIssue[] = [];
  const counts = countBy(entries);

  if (counts.total !== DECK_SIZE) {
    issues.push({
      code: 'deck-size',
      level: 'error',
      message: `A lista tem ${counts.total} cartas; o mínimo e o máximo são ${DECK_SIZE}.`,
    });
  }

  const unresolved = entries.filter((entry) => !entry.card);
  if (unresolved.length > 0) {
    issues.push({
      code: 'unresolved-card',
      level: 'error',
      message: 'Cartas não encontradas na base.',
      cards: unresolved.map((entry) => entry.name),
    });
  }

  const groups = new Map<string, NameGroup>();
  let aceSpec = 0;
  let radiant = 0;

  for (const entry of entries) {
    const card: CardInfo | null = entry.card;
    const key = normalizeCardName(card?.name ?? entry.name);
    const group = groups.get(key) ?? {
      qty: 0,
      original: card?.name ?? entry.name,
      basicEnergy: card?.isBasicEnergy ?? false,
      prismStar: card?.isPrismStar ?? false,
    };
    group.qty += entry.qty;
    groups.set(key, group);

    if (!card) continue;
    if (card.isAceSpec) aceSpec += entry.qty;
    if (card.isRadiant) radiant += entry.qty;
  }

  for (const [key, group] of groups) {
    if (group.basicEnergy) continue;
    if (group.prismStar && group.qty > 1) {
      issues.push({
        code: 'prism-star-limit',
        level: 'error',
        message: `"${group.original}" é Prism Star: máximo 1 cópia.`,
      });
    }
    if (group.qty > MAX_COPIES) {
      issues.push({
        code: 'copy-limit',
        level: 'error',
        message: `"${group.original}" tem ${group.qty} cópias; o limite é ${MAX_COPIES}.`,
      });
    }
    void key;
  }

  if (aceSpec > 1) {
    issues.push({
      code: 'acespec-limit',
      level: 'error',
      message: `A lista tem ${aceSpec} cartas ACE SPEC; o máximo é 1.`,
    });
  }

  if (radiant > 1) {
    issues.push({
      code: 'radiant-limit',
      level: 'error',
      message: `A lista tem ${radiant} Pokémon Radiant; o máximo é 1.`,
    });
  }

  const hasBasicPokemon = entries.some(
    (entry) => entry.card?.category === 'pokemon' && entry.card.stage === 'basic',
  );
  if (!hasBasicPokemon) {
    issues.push({
      code: 'no-basic-pokemon',
      level: 'error',
      message: 'A lista precisa de pelo menos 1 Pokémon Básico.',
    });
  }

  if (requireStandard) {
    const illegal = entries.filter((entry) => entry.card && !entry.card.standard);
    if (illegal.length > 0) {
      issues.push({
        code: 'not-standard',
        level: 'error',
        message: 'Cartas fora do formato Standard.',
        cards: illegal.map((entry) => {
          if (!entry.card) return entry.name;
          const printing = [entry.card.setCode, entry.card.localId].filter(Boolean).join(' ');
          return printing ? `${entry.card.name} (${printing})` : entry.card.name;
        }),
      });
    }
  }

  const ok = issues.every((issue) => issue.level !== 'error');
  return { ok, counts, issues, entries: [...entries] };
}
