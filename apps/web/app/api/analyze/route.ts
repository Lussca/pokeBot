import { NextResponse } from 'next/server';
import { resolve } from 'node:path';
import { parseDeckList } from '@pokebot/rules';
import type { DeckList } from '@pokebot/rules';
import { buildDeckReport, openSqliteStore, resolveDeckList } from '@pokebot/analysis';
import type { CardStore } from '@pokebot/analysis';
import type { DeckEntryInput, ResolvedCardView } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DB_FILE =
  process.env.POKEBOT_DB ??
  resolve(process.cwd(), '..', '..', 'packages', 'cards', 'data', 'pokebot.db');

let store: CardStore | null = null;
function getStore(): CardStore {
  if (!store) store = openSqliteStore(DB_FILE);
  return store;
}

function toDeckList(entries: readonly DeckEntryInput[]): DeckList {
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

export async function POST(request: Request): Promise<NextResponse> {
  let body: { text?: string; entries?: DeckEntryInput[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const list =
    typeof body.text === 'string' && body.text.trim() !== ''
      ? parseDeckList(body.text)
      : toDeckList(Array.isArray(body.entries) ? body.entries : []);

  const cardStore = getStore();
  const { entries, warnings } = resolveDeckList(list, cardStore);
  const report = buildDeckReport(entries, cardStore, warnings);

  const view: ResolvedCardView[] = entries.map((entry) => {
    const record = entry.card ? cardStore.byId(entry.card.id) : undefined;
    const prices = entry.card ? cardStore.pricesOf(entry.card.id) : [];
    return {
      qty: entry.qty,
      name: entry.card?.name ?? entry.name,
      setCode: record?.setCode ?? entry.setCode,
      localId: record?.localId ?? entry.localId,
      cardId: entry.card?.id ?? null,
      image: record?.imageBase ? `${record.imageBase}/low.webp` : null,
      category: entry.card?.category ?? null,
      trainerType: record?.trainerType ?? null,
      stage: entry.card?.stage ?? null,
      standard: entry.card?.standard ?? false,
      isBasicEnergy: entry.card?.isBasicEnergy ?? false,
      resolved: Boolean(entry.card),
      usd: prices.find((price) => price.currency === 'USD')?.value ?? null,
      eur: prices.find((price) => price.currency === 'EUR')?.value ?? null,
    };
  });

  return NextResponse.json({ entries: view, report });
}
