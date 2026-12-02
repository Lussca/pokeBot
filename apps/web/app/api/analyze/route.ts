import { NextResponse } from 'next/server';
import { matchArchetype } from '@pokebot/analysis';
import { analyzeDeck, getStore } from '@/lib/deck';
import { cardImageUrl } from '@/lib/images';
import { loadMeta } from '@/lib/meta';
import type { DeckEntryInput, ResolvedCardView } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  let body: { text?: string; entries?: DeckEntryInput[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const cardStore = getStore();
  const { entries, report } = analyzeDeck(body);

  const view: ResolvedCardView[] = entries.map((entry) => {
    const record = entry.card ? cardStore.byId(entry.card.id) : undefined;
    const prices = entry.card ? cardStore.pricesOf(entry.card.id) : [];
    return {
      qty: entry.qty,
      name: entry.card?.name ?? entry.name,
      setCode: record?.setCode ?? entry.setCode,
      localId: record?.localId ?? entry.localId,
      cardId: entry.card?.id ?? null,
      image: cardImageUrl(record?.imageBase ?? null, record?.setId ?? null, record?.localId ?? null),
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

  const snapshot = loadMeta();
  const match = report.counts.total > 0 ? matchArchetype(entries, snapshot.archetypes) : null;

  return NextResponse.json({
    entries: view,
    report,
    meta: {
      capturedAt: snapshot.capturedAt,
      match,
      top: snapshot.archetypes
        .slice(0, 5)
        .map((archetype) => ({ id: archetype.id, name: archetype.name, share: archetype.share })),
    },
  });
}
