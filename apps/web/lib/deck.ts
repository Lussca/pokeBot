import { resolve } from 'node:path';
import { parseDeckList } from '@pokebot/rules';
import type { DeckList, ResolvedEntry } from '@pokebot/rules';
import { buildDeckReport, openSqliteStore, resolveDeckList } from '@pokebot/analysis';
import type { CardStore, DeckReport } from '@pokebot/analysis';
import type { DeckEntryInput } from './types';

const DB_FILE =
  process.env.POKEBOT_DB ??
  resolve(process.cwd(), '..', '..', 'packages', 'cards', 'data', 'pokebot.db');

let store: CardStore | null = null;

export function getStore(): CardStore {
  if (!store) store = openSqliteStore(DB_FILE);
  return store;
}

export function toDeckList(entries: readonly DeckEntryInput[]): DeckList {
  const mapped = entries
    .filter((entry) => entry && Number.isFinite(entry.qty) && entry.qty > 0)
    .slice(0, 120)
    .map((entry) => ({
      qty: Math.min(Math.floor(entry.qty), 99),
      name: String(entry.name ?? '').slice(0, 90),
      setCode: entry.setCode ?? null,
      localId: entry.localId ?? null,
      section: entry.section ?? ('unknown' as const),
      line: '',
    }));

  return { entries: mapped, declaredTotal: null, raw: '', warnings: [] };
}

export interface AnalyzeResult {
  list: DeckList;
  entries: ResolvedEntry[];
  report: DeckReport;
  warnings: string[];
}

/** Resolve a lista (texto ou entradas) e gera o DeckReport. */
export function analyzeDeck(input: { entries?: DeckEntryInput[]; text?: string }): AnalyzeResult {
  const list =
    typeof input.text === 'string' && input.text.trim() !== ''
      ? parseDeckList(input.text)
      : toDeckList(Array.isArray(input.entries) ? input.entries : []);

  const cardStore = getStore();
  const { entries, warnings } = resolveDeckList(list, cardStore);
  const report = buildDeckReport(entries, cardStore, warnings);

  return { list, entries, report, warnings };
}
