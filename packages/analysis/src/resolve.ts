import type { CardInfo, DeckEntry, DeckList, ResolvedEntry } from '@pokebot/rules';
import { normalizeCardName } from '@pokebot/rules';
import type { CardRecord, CardStore } from './store.ts';
import { normalizeLocalId } from './store.ts';

const ENERGY_SYMBOL: Record<string, string> = {
  G: 'Grass',
  R: 'Fire',
  W: 'Water',
  L: 'Lightning',
  P: 'Psychic',
  F: 'Fighting',
  D: 'Darkness',
  M: 'Metal',
  Y: 'Fairy',
};

const BASIC_ENERGY_TYPES =
  'Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy';

/** "Basic {R} Energy" -> "Basic Fire Energy" */
function expandSymbols(name: string): string {
  return name.replace(/\{([A-Z])\}/g, (_, symbol: string) => ENERGY_SYMBOL[symbol] ?? symbol);
}

function stripBasicPrefix(name: string): string {
  return name.replace(/^Basic\s+/i, '').trim();
}

export function isBasicEnergyName(name: string): boolean {
  const expanded = stripBasicPrefix(expandSymbols(name));
  return new RegExp(`^(${BASIC_ENERGY_TYPES}) Energy$`, 'i').test(expanded);
}

function syntheticBasicEnergy(name: string): CardInfo {
  return {
    id: `basic-energy:${normalizeCardName(stripBasicPrefix(expandSymbols(name)))}`,
    name,
    category: 'energy',
    stage: null,
    isBasicEnergy: true,
    isAceSpec: false,
    isRadiant: false,
    isPrismStar: false,
    standard: true,
    regulationMark: null,
  };
}

export function cardInfoOf(card: CardRecord, store: CardStore): CardInfo {
  return {
    id: card.id,
    name: card.name,
    category: card.category,
    stage: card.stage,
    evolvesFrom: card.evolvesFrom,
    standard: store.isCardLegal(card),
    standardInferred: card.standardInferred,
    setCode: card.setCode,
    localId: card.localId,
    regulationMark: card.regulationMark,
    ...store.flagsOf(card),
  };
}

function preferStandard(cards: readonly CardRecord[]): CardRecord {
  return cards.find((card) => card.standard) ?? (cards[0] as CardRecord);
}

function findByAnyName(name: string, store: CardStore): CardRecord | undefined {
  const variants = [name, stripBasicPrefix(expandSymbols(name)), `Basic ${stripBasicPrefix(name)}`];
  for (const variant of variants) {
    const found = store.byName(variant);
    if (found.length > 0) return preferStandard(found);
  }
  return undefined;
}

export interface ResolveResult {
  entries: ResolvedEntry[];
  warnings: string[];
}

export function resolveDeckList(list: DeckList, store: CardStore): ResolveResult {
  const warnings: string[] = [...list.warnings];
  const entries: ResolvedEntry[] = [];

  for (const entry of list.entries) {
    const resolved = resolveEntry(entry, store, warnings);
    entries.push({ ...entry, card: resolved });
  }

  if (list.declaredTotal !== null) {
    const actual = entries.reduce((sum, entry) => sum + entry.qty, 0);
    if (actual !== list.declaredTotal) {
      warnings.push(
        `Total declarado (${list.declaredTotal}) difere da soma das cartas (${actual}).`,
      );
    }
  }

  return { entries, warnings };
}

function resolveEntry(
  entry: DeckEntry,
  store: CardStore,
  warnings: string[],
): CardInfo | null {
  if (entry.setCode && entry.localId) {
    const exact = store.bySetLocal(entry.setCode, entry.localId);
    if (exact) return cardInfoOf(exact, store);
  }

  // Impressões de promo têm setCode nulo na base (ex.: SWSH251). Resolve pelo
  // nome + número, senão o seletor de impressão "volta" para a impressão padrão.
  if (entry.localId) {
    const wanted = normalizeLocalId(entry.localId);
    const matches = store
      .byName(entry.name)
      .filter((card) => card.localId !== null && normalizeLocalId(card.localId) === wanted);
    if (matches.length > 0) {
      const standard = matches.filter((card) => card.standard);
      const chosen = standard[0] ?? matches[0];
      if (chosen) return cardInfoOf(chosen, store);
    }
  }

  const found = findByAnyName(entry.name, store);
  if (found) {
    const candidates = store.byName(found.name);
    if (candidates.length > 1 && !entry.setCode) {
      const standards = candidates.filter((card) => card.standard);
      if (standards.length > 1) {
        warnings.push(
          `"${entry.name}" tem ${standards.length} impressões Standard; usando a mais recente da base.`,
        );
      }
    }
    return cardInfoOf(found, store);
  }

  if (isBasicEnergyName(entry.name)) {
    return syntheticBasicEnergy(entry.name);
  }

  warnings.push(`Carta não encontrada na base: "${entry.name}".`);
  return null;
}
