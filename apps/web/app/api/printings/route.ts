import { NextResponse } from 'next/server';
import { listPrintings } from '@/lib/db';
import { cardImageUrl } from '@/lib/images';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request): NextResponse {
  const url = new URL(request.url);
  const name = (url.searchParams.get('name') ?? '').trim();
  const setCode = (url.searchParams.get('set') ?? '').trim();
  const localId = (url.searchParams.get('num') ?? '').trim();

  if (name === '') {
    return NextResponse.json({ items: [] });
  }

  const items = listPrintings(name, { setCode, localId }).map((printing) => ({
    id: printing.id,
    name: printing.name,
    namePt: printing.namePt,
    image: cardImageUrl(printing.imageBase, printing.setId, printing.localId),
    setCode: printing.setCode,
    localId: printing.localId,
    setName: printing.setName,
    category: printing.category,
    regulationMark: printing.regulationMark,
    standard: printing.standard,
    standardInferred: printing.standardInferred,
    rarity: printing.rarity,
    usd: printing.usd,
    eur: printing.eur,
    sameCard: printing.sameCard,
    cardLegal: printing.cardLegal,
  }));

  return NextResponse.json({ items });
}
