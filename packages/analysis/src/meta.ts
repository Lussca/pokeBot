import { normalizeCardName } from '@pokebot/rules';
import type { ResolvedEntry } from '@pokebot/rules';

export interface MetaCardInput {
  name: string;
  avgQty: number;
}

export interface MetaArchetypeInput {
  id: number;
  name: string;
  share: number;
  cards: MetaCardInput[];
}

export interface MetaMatch {
  archetype: { id: number; name: string; share: number };
  overlap: number;
  missing: Array<{ name: string; avgQty: number }>;
  extra: Array<{ name: string; qty: number }>;
}

/** Normaliza o nome e remove o prefixo "Basic" das energias. */
function key(name: string): string {
  return normalizeCardName(name).replace(/^basic /, '');
}

/**
 * Compara o deck com os arquétipos do meta.
 * Aderência = soma de min(cópias no deck, média no arquétipo) / soma das médias.
 */
export function matchArchetype(
  entries: readonly ResolvedEntry[],
  archetypes: readonly MetaArchetypeInput[],
): MetaMatch | null {
  const deck = new Map<string, { name: string; qty: number }>();

  for (const entry of entries) {
    if (!entry.card) continue;
    const normalized = key(entry.card.name);
    const current = deck.get(normalized);
    if (current) current.qty += entry.qty;
    else deck.set(normalized, { name: entry.card.name, qty: entry.qty });
  }

  if (deck.size === 0) return null;

  let best: MetaArchetypeInput | null = null;
  let bestScore = 0;

  for (const archetype of archetypes) {
    let expected = 0;
    let matched = 0;

    for (const card of archetype.cards) {
      if (card.avgQty <= 0.05) continue;
      expected += card.avgQty;
      matched += Math.min(deck.get(key(card.name))?.qty ?? 0, card.avgQty);
    }

    if (expected === 0) continue;
    const overlap = matched / expected;
    if (overlap > bestScore) {
      bestScore = overlap;
      best = archetype;
    }
  }

  if (!best) return null;

  const archetypeKeys = new Set(best.cards.map((card) => key(card.name)));

  const missing = best.cards
    .filter((card) => card.avgQty >= 1.5 && !deck.has(key(card.name)))
    .sort((a, b) => b.avgQty - a.avgQty)
    .slice(0, 8)
    .map((card) => ({ name: card.name, avgQty: card.avgQty }));

  const extra = [...deck.entries()]
    .filter(([normalized]) => !archetypeKeys.has(normalized))
    .sort((a, b) => b[1].qty - a[1].qty)
    .slice(0, 8)
    .map(([, card]) => ({ name: card.name, qty: card.qty }));

  return {
    archetype: { id: best.id, name: best.name, share: best.share },
    overlap: bestScore,
    missing,
    extra,
  };
}
