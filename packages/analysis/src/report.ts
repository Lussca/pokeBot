import {
  DECK_SIZE,
  expectedMulligans,
  hypergeometricAtLeast,
  normalizeCardName,
  probDrawByTurn,
  probOpeningWithBasic,
  validateDeck,
} from '@pokebot/rules';
import type { DeckCounts, DeckIssue, ResolvedEntry } from '@pokebot/rules';
import type { CardStore } from './store.ts';

export interface DeckReport {
  format: 'standard';
  counts: DeckCounts;
  legality: { ok: boolean; issues: DeckIssue[] };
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
  suggestions: Array<{
    entryIndex: number;
    name: string;
    fromSet: string | null;
    fromId: string | null;
    toSet: string | null;
    toId: string | null;
  }>;
  warnings: string[];
}

interface EvolutionChain {
  root: string;
  chain: Array<{ name: string; qty: number }>;
}

function buildEvolution(entries: readonly ResolvedEntry[]): EvolutionChain[] {
  const byName = new Map<string, ResolvedEntry>();
  for (const entry of entries) {
    if (entry.card?.category !== 'pokemon') continue;
    const key = normalizeCardName(entry.card.name);
    const existing = byName.get(key);
    if (existing) existing.qty += entry.qty;
    else byName.set(key, { ...entry });
  }

  const chains = new Map<string, EvolutionChain>();
  for (const entry of byName.values()) {
    if (!entry.card) continue;
    let current: ResolvedEntry | undefined = entry;
    const chain: Array<{ name: string; qty: number }> = [
      { name: entry.card.name, qty: entry.qty },
    ];
    let guard = 0;
    while (current?.card?.evolvesFrom && guard++ < 5) {
      const previousName: string = current.card.evolvesFrom;
      const previous = byName.get(normalizeCardName(previousName));
      if (!previous || !previous.card) {
        chain.unshift({ name: previousName, qty: 0 });
        break;
      }
      chain.unshift({ name: previous.card.name, qty: previous.qty });
      current = previous;
    }
    if (chain.length > 1) {
      chains.set(chain.map((step) => step.name).join(' > '), {
        root: chain[0]?.name ?? '',
        chain,
      });
    }
  }

  const all = [...chains.values()];
  // Mostra só a cadeia máxima: "Dreepy > Drakloak" é prefixo de "Dreepy > Drakloak > Dragapult ex".
  return all.filter(
    (candidate) =>
      !all.some(
        (other) =>
          other.chain.length > candidate.chain.length &&
          candidate.chain.every((step, index) => other.chain[index]?.name === step.name),
      ),
  );
}

function describeGaps(roleCounts: Record<string, number>, energy: number): string[] {
  const gaps: string[] = [];
  if ((roleCounts['recovery'] ?? 0) === 0) {
    gaps.push('sem recuperação do descarte (ex.: Super Rod) — perde recursos no late game');
  }
  if ((roleCounts['gust'] ?? 0) === 0) {
    gaps.push('sem "gust" — não consegue forçar o alvo do oponente');
  }
  const engine = (roleCounts['draw'] ?? 0) + (roleCounts['search'] ?? 0);
  if (engine < 8) {
    gaps.push(`engine de compra/busca baixa (${engine} cartas) para um deck de 60`);
  }
  if ((roleCounts['switch'] ?? 0) === 0) {
    gaps.push('sem troca de ativo — risco de ficar preso num ativo ruim');
  }
  if (energy < 10 && (roleCounts['acceleration'] ?? 0) === 0) {
    gaps.push(`pouca energia (${energy}) e sem aceleração de energia`);
  }
  return gaps;
}

export function buildDeckReport(
  entries: readonly ResolvedEntry[],
  store: CardStore,
  warnings: readonly string[] = [],
): DeckReport {
  const validation = validateDeck(entries);
  const counts = validation.counts;
  const total = counts.total > 0 ? counts.total : DECK_SIZE;

  const basics = entries
    .filter((entry) => entry.card?.category === 'pokemon' && entry.card.stage === 'basic')
    .reduce((sum, entry) => sum + entry.qty, 0);

  const energy = entries
    .filter((entry) => entry.card?.category === 'energy')
    .reduce((sum, entry) => sum + entry.qty, 0);

  const pOpeningBasic = probOpeningWithBasic(total, basics);

  const roleCounts: Record<string, number> = {};
  const byName = new Map<string, { qty: number; cardId: string }>();
  for (const entry of entries) {
    if (!entry.card) continue;
    const key = normalizeCardName(entry.card.name);
    const existing = byName.get(key);
    if (existing) existing.qty += entry.qty;
    else byName.set(key, { qty: entry.qty, cardId: entry.card.id });
  }
  for (const { qty, cardId } of byName.values()) {
    for (const role of store.rolesOf(cardId)) {
      roleCounts[role] = (roleCounts[role] ?? 0) + qty;
    }
  }

  const keyCards = entries
    .filter((entry) => entry.card?.category === 'pokemon' && entry.qty >= 2)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5)
    .map((entry) => ({
      name: entry.card?.name ?? entry.name,
      copies: entry.qty,
      pByTurn3: probDrawByTurn(entry.qty, total, 3),
    }));

  const price = {
    eur: { total: 0, missing: [] as string[] },
    usd: { total: 0, missing: [] as string[] },
    top: [] as DeckReport['price']['top'],
  };
  const seenPrice = new Set<string>();

  for (const entry of entries) {
    if (!entry.card) continue;
    const infos = store.pricesOf(entry.card.id);
    const eur = infos.find((info) => info.currency === 'EUR');
    const usd = infos.find((info) => info.currency === 'USD');

    if (eur) price.eur.total += eur.value * entry.qty;
    else if (!entry.card.isBasicEnergy) price.eur.missing.push(entry.card.name);

    if (usd) price.usd.total += usd.value * entry.qty;
    else if (!entry.card.isBasicEnergy) price.usd.missing.push(entry.card.name);

    if (infos.length > 0 && !seenPrice.has(entry.card.id)) {
      seenPrice.add(entry.card.id);
      const best = infos.reduce((a, b) => (b.value > a.value ? b : a));
      price.top.push({
        name: entry.card.name,
        currency: best.currency,
        unit: best.value,
        qty: entry.qty,
      });
    }
  }

  price.top.sort((a, b) => b.unit - a.unit);
  price.top = price.top.slice(0, 10);

  const inferredNames = [
    ...new Set(
      entries
        .filter((entry) => entry.card?.standardInferred)
        .map((entry) => entry.card?.name ?? entry.name),
    ),
  ];
  const allWarnings = [...warnings];
  if (inferredNames.length > 0) {
    const preview = inferredNames.slice(0, 6).join(', ');
    allWarnings.push(
      `Legalidade inferida para ${inferredNames.length} carta(s) de set recém-lançado (a fonte ainda não marcou): ${preview}${inferredNames.length > 6 ? '…' : ''}`,
    );
  }

  // Para cartas fora do formato, procura uma impressão legal do mesmo nome.
  const suggestions: DeckReport['suggestions'] = [];
  const seenSuggestion = new Set<string>();
  entries.forEach((entry, index) => {
    if (!entry.card || entry.card.standard) return;
    const key = normalizeCardName(entry.card.name);
    if (seenSuggestion.has(key)) return;
    const alternatives = store
      .byName(entry.card.name)
      .filter((card) => card.standard)
      .sort(
        (a, b) =>
          (b.regulationMark?.charCodeAt(0) ?? 0) - (a.regulationMark?.charCodeAt(0) ?? 0),
      );
    if (alternatives.length === 0) return;
    seenSuggestion.add(key);
    const target = alternatives[0];
    if (!target) return;
    suggestions.push({
      entryIndex: index,
      name: entry.card.name,
      fromSet: entry.card.setCode ?? null,
      fromId: entry.card.localId ?? null,
      toSet: target.setCode,
      toId: target.localId,
    });
  });

  return {
    format: 'standard',
    counts,
    legality: { ok: validation.ok, issues: validation.issues },
    consistency: {
      basics,
      pOpeningBasic,
      expectedMulligans: expectedMulligans(pOpeningBasic),
      energy,
      pEnergyTurn2: hypergeometricAtLeast(1, total, energy, 9),
      keyCards,
    },
    roles: { counts: roleCounts, gaps: describeGaps(roleCounts, energy) },
    evolution: buildEvolution(entries),
    price,
    suggestions,
    warnings: allWarnings,
  };
}
