/**
 * Sincroniza o catálogo local com o PokéWallet (fonte primária) e mantém o
 * TCGdex como base/fallback. Sem chave ou sem orçamento, nada é apagado.
 *
 * Uso:
 *   npm run sync -w @pokebot/cards -- --sets=3            (dry-run)
 *   npm run sync -w @pokebot/cards -- --sets=3 --apply    (grava)
 *   npm run sync -w @pokebot/cards -- --set=ASC,MEG --apply
 */

import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openDb } from './db.ts';
import { detectRoles } from './roles.ts';
import { computeStandard } from './standard.ts';
import type {
  CardCategory,
  NormalizedCard,
  PriceRow,
  RawAttack,
} from './types.ts';
import {
  PokewalletBudgetError,
  PokewalletClient,
  PokewalletRateLimitError,
  formatBudget,
  type PokewalletCard,
  type PokewalletSet,
} from './pokewallet.ts';

const DB_FILE =
  process.env.POKEBOT_DB ?? fileURLToPath(new URL('../data/pokebot.db', import.meta.url));
const REPORT_FILE = fileURLToPath(new URL('../data/pokewallet-report.json', import.meta.url));

interface Args {
  apply: boolean;
  sets: number;
  setCodes: string[];
  lang: string | null;
  reserve: number;
  allLanguages: boolean;
  includeSpecial: boolean;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    apply: false,
    sets: 5,
    setCodes: [],
    lang: null,
    reserve: 10,
    allLanguages: false,
    includeSpecial: false,
  };
  for (const arg of argv) {
    if (arg === '--apply') args.apply = true;
    else if (arg === '--all-languages') args.allLanguages = true;
    else if (arg === '--include-special') args.includeSpecial = true;
    else if (arg.startsWith('--sets=')) args.sets = Math.max(0, Number(arg.slice(7)) || 0);
    else if (arg.startsWith('--set=')) {
      args.setCodes = arg
        .slice(6)
        .split(',')
        .map((value) => value.trim().toUpperCase())
        .filter(Boolean);
    } else if (arg.startsWith('--lang=')) args.lang = arg.slice(7) || null;
    else if (arg.startsWith('--reserve=')) args.reserve = Math.max(0, Number(arg.slice(10)) || 0);
  }
  return args;
}

/** Sets especiais que não são coleções Standard normais. */
const SPECIAL_NAME = /^(extended art\b|play!|prize pack|gem pack)/i;

interface DbCard {
  id: string;
  name: string;
  setId: string | null;
  setCode: string | null;
  setName: string | null;
  localId: string | null;
  text: string;
  imageBase: string | null;
}

interface SetInfo {
  setName: string;
  setCode: string | null;
  setId: string | null;
  releaseDate: string | null;
  standard: boolean;
}

interface SetReport {
  set: string;
  setCode: string | null;
  language: string | null;
  releaseDate: string | null;
  dbCards: number;
  pokewalletCards: number;
  matched: number;
  missing: number;
  prices: number;
  missingSamples: Array<{ number: string; name: string }>;
}

interface Plan {
  newCards: Array<{ card: NormalizedCard; prices: PriceRow[] }>;
  updates: Array<{ id: string; sourceId: string; text: string | null; prices: PriceRow[] }>;
  report: SetReport;
}

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "196/198" → "196"; "TG24" → "TG24"; "001" → "1". */
export function pokemonNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  const numerator = value.split('/')[0]?.trim();
  if (!numerator) return null;
  return /^\d+$/.test(numerator) ? String(Number(numerator)) : numerator.toUpperCase();
}

export function parseReleaseDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/(\d+)(st|nd|rd|th)/i, '$1');
  const time = Date.parse(cleaned);
  return Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 10);
}

const ENERGY: Record<string, string> = {
  G: 'Grass',
  R: 'Fire',
  W: 'Water',
  L: 'Lightning',
  P: 'Psychic',
  F: 'Fighting',
  D: 'Darkness',
  M: 'Metal',
  Y: 'Fairy',
  N: 'Dragon',
  C: 'Colorless',
};

export function stripHtml(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAttacks(lines: readonly string[] | null | undefined): RawAttack[] {
  if (!lines) return [];
  return lines.map((line) => {
    const clean = stripHtml(line);
    const costMatch = clean.match(/^((?:\[[A-Z]\]\s*)+)/);
    const costToken = costMatch?.[1] ?? '';
    const cost = costToken
      ? [...costToken.matchAll(/\[([A-Z])\]/g)].map((match) => ENERGY[match[1] ?? ''] ?? 'Colorless')
      : [];
    const rest = costToken ? clean.slice(costToken.length).trim() : clean;

    const paren = rest.match(/^(.*?)\s*\(([^)]*)\)\s*(.*)$/);
    const name = (paren?.[1] ?? rest).trim() || 'Ataque';
    return {
      name,
      cost,
      damage: paren?.[2] ?? '',
      effect: paren?.[3] ?? '',
    };
  });
}

function inferCategory(info: PokewalletCard['card_info']): CardCategory {
  const type = (info.card_type ?? '').toLowerCase();
  if (type.includes('energy')) return 'energy';
  if (type.includes('trainer')) return 'trainer';
  if (info.stage || info.hp || (info.attacks?.length ?? 0) > 0) return 'pokemon';
  if (/energy/i.test(info.name)) return 'energy';
  return 'trainer';
}

const STAGE: Record<string, string> = {
  basic: 'basic',
  'stage 1': 'stage1',
  stage1: 'stage1',
  'stage 2': 'stage2',
  stage2: 'stage2',
  mega: 'stage2',
  vmax: 'stage2',
  vstar: 'basic',
};

function inferStage(value: string | null | undefined): string | null {
  if (!value) return null;
  return STAGE[value.trim().toLowerCase()] ?? null;
}

function inferTrainerType(info: PokewalletCard['card_info']): string | null {
  const type = info.card_type ?? '';
  const match = type.match(/trainer\s*-\s*(\w+)/i);
  if (match) return match[1]?.toLowerCase() ?? null;
  const known = ['item', 'supporter', 'stadium', 'tool'];
  const lower = type.toLowerCase();
  return known.find((value) => lower.includes(value)) ?? null;
}

function pricesOf(card: PokewalletCard, cardId = `pw-${card.id}`): PriceRow[] {
  const prices: PriceRow[] = [];
  for (const price of card.tcgplayer?.prices ?? []) {
    prices.push({
      cardId,
      source: 'tcgplayer',
      variant: price.sub_type_name ?? 'normal',
      currency: 'USD',
      low: price.low_price ?? null,
      trend: price.market_price ?? null,
      avg: price.mid_price ?? null,
      updatedAt: price.updated_at ?? null,
    });
  }
  for (const price of card.cardmarket?.prices ?? []) {
    prices.push({
      cardId,
      source: 'cardmarket',
      variant: price.variant_type ?? 'normal',
      currency: 'EUR',
      low: price.low ?? null,
      trend: price.trend ?? null,
      avg: price.avg ?? null,
      updatedAt: price.updated_at ?? null,
    });
  }
  return prices;
}

function cardName(card: PokewalletCard): string {
  const info = card.card_info;
  const base = (info.clean_name ?? info.name).trim();
  return base.replace(/\s+-\s+\d+\/\d+.*$/, '').trim();
}

/** Converte um card do PokéWallet no modelo interno (para cartas que faltam). */
export function normalizePokewalletCard(
  card: PokewalletCard,
  set: SetInfo,
  now = new Date().toISOString(),
): NormalizedCard {
  const info = card.card_info;
  const name = cardName(card);
  const category = inferCategory(info);
  const attacks = parseAttacks(info.attacks);
  const text = [stripHtml(info.card_text), ...(info.attacks ?? []).map(stripHtml)]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isBasicEnergy =
    category === 'energy' && /^(basic\s+)?[a-z]+\s+energy$/i.test(name.trim());

  return {
    id: `pw-${card.id}`,
    name,
    namePt: null,
    localId: pokemonNumber(info.card_number),
    setId: set.setId,
    setName: set.setName,
    setCode: set.setCode,
    serieId: null,
    category,
    trainerType: category === 'trainer' ? inferTrainerType(info) : null,
    energyType: isBasicEnergy ? 'Normal' : null,
    stage: category === 'pokemon' ? inferStage(info.stage) : null,
    evolvesFrom: null,
    suffix: null,
    hp: info.hp === null || info.hp === '' ? null : Number(info.hp),
    retreat: info.retreat_cost === null || info.retreat_cost === '' ? null : Number(info.retreat_cost),
    types: [],
    attacks,
    abilities: [],
    effect: null,
    rules: [],
    regulationMark: null,
    standard: set.standard,
    standardInferred: set.standard,
    expanded: false,
    rarity: info.rarity,
    imageBase: null,
    releaseDate: set.releaseDate,
    text,
    updatedAt: now,
  };
}

function loadExisting(db: DatabaseSync): {
  cards: DbCard[];
  byCodeNumber: Map<string, DbCard>;
  byNameNumber: Map<string, DbCard>;
  setByCode: Map<string, SetInfo>;
  setByName: Map<string, SetInfo>;
  countByCode: Map<string, number>;
} {
  const rows = db
    .prepare(
      `SELECT id, name, set_code, set_id, set_name, local_id, text, image_base, standard
         FROM cards`,
    )
    .all() as Array<{
    id: string;
    name: string;
    set_code: string | null;
    set_id: string | null;
    set_name: string | null;
    local_id: string | null;
    text: string | null;
    image_base: string | null;
    standard: number;
  }>;

  const byCodeNumber = new Map<string, DbCard>();
  const byNameNumber = new Map<string, DbCard>();
  const setByCode = new Map<string, SetInfo>();
  const setByName = new Map<string, SetInfo>();
  const countByCode = new Map<string, number>();

  const cards: DbCard[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    setId: row.set_id,
    setCode: row.set_code,
    setName: row.set_name,
    localId: row.local_id,
    text: row.text ?? '',
    imageBase: row.image_base,
  }));

  for (let index = 0; index < cards.length; index += 1) {
    const card = cards[index]!;
    const row = rows[index]!;
    const number = pokemonNumber(card.localId);
    if (number) {
      if (card.setCode) {
        const code = card.setCode.toUpperCase();
        byCodeNumber.set(`${code}|${number}`, card);
        countByCode.set(code, (countByCode.get(code) ?? 0) + 1);
      }
      byNameNumber.set(`${normalizeName(card.name)}|${number}`, card);
    }

    if (card.setCode) {
      const code = card.setCode.toUpperCase();
      const current = setByCode.get(code);
      if (!current) {
        setByCode.set(code, {
          setName: card.setName ?? code,
          setCode: card.setCode,
          setId: card.setId,
          releaseDate: null,
          standard: row.standard === 1,
        });
      } else if (row.standard === 1) {
        current.standard = true;
      }
    }
    if (card.setName) {
      const nameKey = normalizeName(card.setName);
      if (!setByName.has(nameKey)) {
        setByName.set(nameKey, {
          setName: card.setName,
          setCode: card.setCode,
          setId: card.setId,
          releaseDate: null,
          standard: row.standard === 1,
        });
      } else if (row.standard === 1) {
        const entry = setByName.get(nameKey);
        if (entry) entry.standard = true;
      }
    }
  }

  return { cards, byCodeNumber, byNameNumber, setByCode, setByName, countByCode };
}

function resolveSet(
  set: PokewalletSet,
  existing: ReturnType<typeof loadExisting>,
): SetInfo {
  const codeCandidate =
    set.set_code && /^[A-Za-z]/.test(set.set_code) ? set.set_code.toUpperCase() : null;
  const byCode = codeCandidate ? existing.setByCode.get(codeCandidate) : undefined;
  const byName = existing.setByName.get(normalizeName(set.name));

  return {
    setName: set.name,
    setCode: byCode?.setCode ?? codeCandidate ?? byName?.setCode ?? null,
    setId: byCode?.setId ?? byName?.setId ?? null,
    releaseDate: parseReleaseDate(set.release_date),
    standard: byCode?.standard ?? byName?.standard ?? false,
  };
}

function pageUrlSetId(set: PokewalletSet): string {
  return set.set_id || set.set_code || '';
}

async function fetchSetCards(
  client: PokewalletClient,
  set: PokewalletSet,
  lang: string | null,
): Promise<PokewalletCard[]> {
  const cards: PokewalletCard[] = [];
  const pageSize = 200;

  // A resposta paginada do PokéWallet não informa o total; paramos quando a
  // página vier incompleta. (ASC, por exemplo, tem 580 entradas = 3 páginas.)
  for (let page = 1; page <= 20; page += 1) {
    const result = await client.listSetCards(pageUrlSetId(set), page, pageSize, lang ?? undefined);
    cards.push(...result.cards);
    if (result.cards.length < pageSize) break;
  }

  return cards.filter((card) => card.card_info.product_type === 'card');
}

function planSet(
  set: PokewalletSet,
  cards: readonly PokewalletCard[],
  existing: ReturnType<typeof loadExisting>,
  setInfo: SetInfo,
): Plan {
  const report: SetReport = {
    set: set.name,
    setCode: setInfo.setCode,
    language: set.language,
    releaseDate: setInfo.releaseDate,
    dbCards: setInfo.setCode
      ? (existing.countByCode.get(setInfo.setCode.toUpperCase()) ?? 0)
      : 0,
    pokewalletCards: cards.length,
    matched: 0,
    missing: 0,
    prices: 0,
    missingSamples: [],
  };
  const plan: Plan = { newCards: [], updates: [], report };
  const seenNumbers = new Set<string>();

  for (const card of cards) {
    const info = card.card_info;
    const number = pokemonNumber(info.card_number);
    if (!number || seenNumbers.has(number)) continue;
    seenNumbers.add(number);

    const match =
      (setInfo.setCode
        ? existing.byCodeNumber.get(`${setInfo.setCode.toUpperCase()}|${number}`)
        : undefined) ?? existing.byNameNumber.get(`${normalizeName(cardName(card))}|${number}`);

    if (match) {
      report.matched += 1;
      const text = info.card_text ? stripHtml(info.card_text) : '';
      const prices = pricesOf(card).map((price) => ({ ...price, cardId: match.id }));
      report.prices += prices.length;
      plan.updates.push({
        id: match.id,
        sourceId: card.id,
        text: match.text.trim() === '' && text !== '' ? text : null,
        prices,
      });
      continue;
    }

    report.missing += 1;
    if (report.missingSamples.length < 10) {
      report.missingSamples.push({ number, name: cardName(card) });
    }
    const card2 = normalizePokewalletCard(card, setInfo);
    const newPrices = pricesOf(card, card2.id);
    report.prices += newPrices.length;
    plan.newCards.push({ card: card2, prices: newPrices });
  }

  report.dbCards = setInfo.setCode
    ? (existing.countByCode.get(setInfo.setCode.toUpperCase()) ?? 0)
    : 0;
  return plan;
}

function applyPlan(db: DatabaseSync, plan: Plan): void {
  const insertCard = db.prepare(`
    INSERT OR IGNORE INTO cards (
      id, name, name_pt, local_id, set_id, set_name, set_code, serie_id, category, trainer_type, energy_type,
      stage, evolves_from, suffix, hp, retreat, types, attacks, abilities, effect,
      regulation_mark, standard, standard_inferred, expanded, rarity, image_base,
      release_date, text, updated_at, source, source_id, source_updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pokewallet', ?, ?)
  `);
  const insertPrice = db.prepare(`
    INSERT OR REPLACE INTO card_prices
      (card_id, source, variant, currency, low, trend, avg, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRole = db.prepare(
    'INSERT OR REPLACE INTO card_roles (card_id, role, confidence) VALUES (?, ?, ?)',
  );
  const clearRoles = db.prepare('DELETE FROM card_roles WHERE card_id = ?');
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    for (const { card, prices } of plan.newCards) {
      insertCard.run(
        card.id,
        card.name,
        card.namePt,
        card.localId,
        card.setId,
        card.setName,
        card.setCode,
        card.serieId,
        card.category,
        card.trainerType,
        card.energyType,
        card.stage,
        card.evolvesFrom,
        card.suffix,
        card.hp,
        card.retreat,
        JSON.stringify(card.types),
        JSON.stringify(card.attacks),
        JSON.stringify(card.abilities),
        card.effect,
        card.regulationMark,
        card.standard ? 1 : 0,
        card.standardInferred ? 1 : 0,
        card.expanded ? 1 : 0,
        card.rarity,
        card.imageBase,
        card.releaseDate,
        card.text,
        now,
        card.id.replace(/^pw-/, ''),
        now,
      );
      for (const price of prices) {
        insertPrice.run(
          price.cardId,
          price.source,
          price.variant,
          price.currency,
          price.low,
          price.trend,
          price.avg,
          price.updatedAt,
        );
      }
      clearRoles.run(card.id);
      for (const role of detectRoles(card)) {
        insertRole.run(card.id, role.role, role.confidence);
      }
    }

    const updateSource = db.prepare(
      `UPDATE cards SET source = 'pokewallet', source_id = ?, source_updated_at = ? WHERE id = ?`,
    );
    const updateText = db.prepare(
      `UPDATE cards SET text = ?, source = 'pokewallet', source_id = ?, source_updated_at = ? WHERE id = ?`,
    );

    for (const update of plan.updates) {
      if (update.text !== null) updateText.run(update.text, update.sourceId, now, update.id);
      else updateSource.run(update.sourceId, now, update.id);

      for (const price of update.prices) {
        insertPrice.run(
          price.cardId,
          price.source,
          price.variant,
          price.currency,
          price.low,
          price.trend,
          price.avg,
          price.updatedAt,
        );
      }
    }

    // Recalcula a legalidade Standard com as cartas novas.
    const rows = db
      .prepare(
        `SELECT id, standard, regulation_mark, release_date, category, energy_type, set_id, serie_id
           FROM cards`,
      )
      .all() as Array<{
      id: string;
      standard: number;
      regulation_mark: string | null;
      release_date: string | null;
      category: string;
      energy_type: string | null;
      set_id: string | null;
      serie_id: string | null;
    }>;

    const computed = computeStandard(
      rows.map((row) => ({
        standard: row.standard === 1,
        regulationMark: row.regulation_mark,
        releaseDate: row.release_date,
        isBasicEnergy: row.category === 'energy' && row.energy_type === 'Normal',
        setId: row.set_id,
        serieId: row.serie_id,
      })),
    );
    const updateStandard = db.prepare(
      'UPDATE cards SET standard = ?, standard_inferred = ? WHERE id = ?',
    );
    rows.forEach((row, index) => {
      const value = computed.standard[index] ?? (row.standard === 1);
      const inferred = value && row.standard !== 1 ? 1 : 0;
      updateStandard.run(value ? 1 : 0, inferred, row.id);
    });

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function saveState(
  db: DatabaseSync,
  set: SetInfo | null,
  client: PokewalletClient,
  notes: string,
): void {
  db.prepare(
    `INSERT INTO sync_state (source, last_set, remaining_hour, remaining_day, updated_at, notes)
     VALUES ('pokewallet', ?, ?, ?, ?, ?)
     ON CONFLICT(source) DO UPDATE SET
       last_set = excluded.last_set,
       remaining_hour = excluded.remaining_hour,
       remaining_day = excluded.remaining_day,
       updated_at = excluded.updated_at,
       notes = excluded.notes`,
  ).run(
    set ? (set.setCode ?? set.setName) : null,
    client.budget.remainingHour,
    client.budget.remainingDay,
    new Date().toISOString(),
    notes,
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const client = new PokewalletClient({ reserve: args.reserve });

  if (!client.configured) {
    console.error(
      'POKEWALLET_API_KEY não configurada.\n' +
        'Crie uma chave grátis em https://pokewallet.io e adicione no apps/web/.env.local:\n' +
        '  POKEWALLET_API_KEY=pk_live_...\n' +
        'O app continua usando o banco TCGdex enquanto isso.',
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `PokéWallet — ${args.apply ? 'GRAVANDO' : 'dry-run'} — sets: ${
      args.setCodes.length > 0 ? args.setCodes.join(',') : `top ${args.sets} mais recentes`
    }`,
  );

  const db = openDb(DB_FILE);
  const existing = loadExisting(db);

  let sets: PokewalletSet[];
  try {
    sets = await client.listSets();
  } catch (error) {
    if (error instanceof PokewalletBudgetError || error instanceof PokewalletRateLimitError) {
      console.error(`Limite do PokéWallet: ${error.message}`);
      saveState(db, null, client, error.message);
      db.close();
      return;
    }
    throw error;
  }

  const releaseTime = (set: PokewalletSet): number => {
    const date = parseReleaseDate(set.release_date);
    return date ? Date.parse(date) : 0;
  };
  const pool =
    args.allLanguages || args.setCodes.length > 0
      ? sets
      : sets.filter((set) => set.language === null || set.language === 'eng');
  const sorted = [...pool].sort((a, b) => releaseTime(b) - releaseTime(a));

  const selected = ((): PokewalletSet[] => {
    if (args.setCodes.length > 0) {
      const chosen: PokewalletSet[] = [];
      for (const code of args.setCodes) {
        const candidates = sorted.filter(
          (set) => (set.set_code ?? '').toUpperCase() === code || set.set_id === code,
        );
        if (candidates.length === 0) {
          console.warn(`Set ${code} não encontrado no PokéWallet.`);
          continue;
        }
        const known = candidates.filter((set) =>
          existing.setByName.has(normalizeName(set.name)),
        );
        if (candidates.length > 1) {
          console.warn(
            `Código ${code} ambíguo (${candidates.map((set) => set.name).join(' / ')}); usando ${
              known[0]?.name ?? candidates[0]!.name
            }.`,
          );
        }
        chosen.push(known[0] ?? candidates[0]!);
      }
      return chosen;
    }

    const codeCounts = new Map<string, number>();
    for (const set of sorted) {
      if (!set.set_code) continue;
      const code = set.set_code.toUpperCase();
      codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
    }

    const visible = sorted.filter((set) => {
      if (SPECIAL_NAME.test(set.name) && !args.includeSpecial) return false;
      const code = set.set_code?.toUpperCase();
      const duplicate = code ? (codeCounts.get(code) ?? 0) > 1 : false;
      const known = existing.setByName.has(normalizeName(set.name));
      return !duplicate || known || args.includeSpecial;
    });
    return visible.slice(0, Math.max(0, args.sets));
  })();

  console.log(
    `Sets encontrados: ${sets.length} (${pool.length} ${args.allLanguages ? 'no total' : 'em inglês'}) · selecionados: ${selected.length}`,
  );
  const reports: SetReport[] = [];
  let stopped: string | null = null;

  for (const set of selected) {
    const setInfo = resolveSet(set, existing);
    let cards: PokewalletCard[];
    try {
      cards = await fetchSetCards(client, set, args.lang);
    } catch (error) {
      if (error instanceof PokewalletBudgetError || error instanceof PokewalletRateLimitError) {
        stopped = error.message;
        saveState(db, setInfo, client, stopped);
        break;
      }
      console.error(`Falha no set ${set.name}: ${String(error)}`);
      continue;
    }

    const plan = planSet(set, cards, existing, setInfo);
    reports.push(plan.report);
    console.log(
      `\n${set.name} (${setInfo.setCode ?? set.set_id}) — PokéWallet ${plan.report.pokewalletCards} cartas · ` +
        `casadas ${plan.report.matched} · faltando ${plan.report.missing} · preços ${plan.report.prices}`,
    );
    if (plan.report.missingSamples.length > 0) {
      console.log(
        `  exemplos novos: ${plan.report.missingSamples
          .slice(0, 5)
          .map((sample) => `${sample.number} ${sample.name}`)
          .join(' · ')}`,
      );
    }
    if (plan.report.prices === 0) {
      console.log('  (endpoint de sets não traz preços; os preços do TCGdex são mantidos)');
    }

    if (args.apply) {
      applyPlan(db, plan);
      saveState(db, setInfo, client, 'ok');
      console.log(
        `  aplicado: +${plan.newCards.length} cartas, ${plan.updates.length} atualizações, ` +
          `${plan.updates.reduce((sum, item) => sum + item.prices.length, 0)} preços`,
      );
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: args.apply ? 'apply' : 'dry-run',
    budget: client.budget,
    stopped,
    sets: reports,
  };
  mkdirSync(dirname(REPORT_FILE), { recursive: true });
  writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2));

  console.log(`\nOrçamento PokéWallet: ${formatBudget(client.budget)}`);
  if (stopped) console.log(`Parou antes do fim: ${stopped} (o banco TCGdex segue intacto)`);
  console.log(`Relatório: ${REPORT_FILE}`);

  db.close();
}

const isEntryPoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isEntryPoint) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
