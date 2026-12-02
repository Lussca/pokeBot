import { normalizeCardName } from '@pokebot/rules';
import type { CardInfo, ResolvedEntry } from '@pokebot/rules';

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
  /**
   * `meta`: arquétipo do snapshot do Limitless cuja carta-assinatura está no deck.
   * `deck`: nenhum arquétipo do snapshot corresponde; o nome vem do próprio deck.
   */
  source: 'meta' | 'deck';
  overlap: number;
  missing: Array<{ name: string; avgQty: number }>;
  extra: Array<{ name: string; qty: number }>;
}

interface DeckCard {
  name: string;
  qty: number;
  category: CardInfo['category'];
  stage: string | null;
  loose: string;
}

/** Normaliza o nome e remove o prefixo "Basic" das energias. */
function key(name: string): string {
  return normalizeCardName(name).replace(/^basic /, '');
}

/** Normalização mais agressiva, para comparar nomes de arquétipo (tira ' e -). */
function looseKey(name: string): string {
  return normalizeCardName(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pokémon que dão nome ao arquétipo (ex.: "Dragapult ex" em "Dragapult ex",
 * "Crustle" em "Crustle Mysterious Rock Inn"). Arquétipos genéricos ("Basic Box")
 * não têm assinatura e não são usados para casar o deck.
 */
function signatureNames(archetype: MetaArchetypeInput): string[] {
  const target = looseKey(archetype.name);
  if (!target) return [];

  const signatures = new Set<string>();
  for (const card of archetype.cards) {
    const cardKey = looseKey(card.name);
    if (cardKey.length < 4) continue;
    if (target.includes(cardKey)) signatures.add(cardKey);
  }
  return [...signatures];
}

function deckHasSignature(signatures: readonly string[], pokemonNames: readonly string[]): boolean {
  return signatures.some((signature) =>
    pokemonNames.some(
      (name) => name === signature || (name.length >= signature.length && name.includes(signature)),
    ),
  );
}

const STAGE_RANK: Record<string, number> = { stage2: 3, stage1: 2, basic: 1 };

/**
 * Sem arquétipo no snapshot: usa o Pokémon de evolução mais alta do deck
 * (ex.: um deck com Ethan's Typhlosion + Drakloak de apoio vira "Ethan's Typhlosion").
 * Empate no topo vira null — melhor não inventar do que escolher um apoio.
 */
function inferDeckArchetype(deck: readonly DeckCard[]): string | null {
  const pokemon = deck.filter((card) => card.category === 'pokemon');
  if (pokemon.length === 0) return null;

  const topStage = Math.max(...pokemon.map((card) => STAGE_RANK[card.stage ?? ''] ?? 0));
  const top = pokemon.filter((card) => (STAGE_RANK[card.stage ?? ''] ?? 0) === topStage);
  const maxQty = Math.max(...top.map((card) => card.qty));
  const leaders = top.filter((card) => card.qty === maxQty);

  const [leader] = leaders;
  return leaders.length === 1 && leader ? leader.name : null;
}

/**
 * Compara o deck com os arquétipos do meta.
 *
 * Um arquétipo só é considerado quando o Pokémon que dá nome a ele está no deck —
 * evita chamar de "Dragapult ex" um deck que só usa a linha Dreepy/Drakloak como
 * motor de compra. Se nenhum arquétipo do snapshot servir, o nome vem do próprio
 * deck (`source: 'deck'`).
 *
 * Aderência = soma de min(cópias no deck, média no arquétipo) / soma das médias.
 */
export function matchArchetype(
  entries: readonly ResolvedEntry[],
  archetypes: readonly MetaArchetypeInput[],
): MetaMatch | null {
  const deck = new Map<string, DeckCard>();

  for (const entry of entries) {
    if (!entry.card) continue;
    const normalized = key(entry.card.name);
    const current = deck.get(normalized);
    if (current) {
      current.qty += entry.qty;
    } else {
      deck.set(normalized, {
        name: entry.card.name,
        qty: entry.qty,
        category: entry.card.category,
        stage: entry.card.stage,
        loose: looseKey(entry.card.name),
      });
    }
  }

  if (deck.size === 0) return null;

  const pokemonNames = [...deck.values()]
    .filter((card) => card.category === 'pokemon')
    .map((card) => card.loose);

  let best: MetaArchetypeInput | null = null;
  let bestScore = 0;

  for (const archetype of archetypes) {
    const signatures = signatureNames(archetype);
    if (signatures.length === 0) continue;
    if (!deckHasSignature(signatures, pokemonNames)) continue;

    let expected = 0;
    let matched = 0;

    for (const card of archetype.cards) {
      if (card.avgQty <= 0.05) continue;
      expected += card.avgQty;
      matched += Math.min(deck.get(key(card.name))?.qty ?? 0, card.avgQty);
    }

    if (expected === 0) continue;
    const overlap = matched / expected;
    if (!best || overlap > bestScore) {
      bestScore = overlap;
      best = archetype;
    }
  }

  if (!best) {
    const name = inferDeckArchetype([...deck.values()]);
    if (!name) return null;
    return {
      archetype: { id: -1, name, share: 0 },
      source: 'deck',
      overlap: 0,
      missing: [],
      extra: [],
    };
  }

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
    source: 'meta',
    overlap: bestScore,
    missing,
    extra,
  };
}
