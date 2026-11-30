import { NextResponse } from 'next/server';
import { imageUrl, listPrintings } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request): NextResponse {
  const url = new URL(request.url);
  const name = (url.searchParams.get('name') ?? '').trim();

  if (name === '') {
    return NextResponse.json({ items: [] });
  }

  const items = listPrintings(name).map((printing) => ({
    id: printing.id,
    name: printing.name,
    namePt: printing.namePt,
    image: imageUrl(printing.imageBase),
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
  }));

  return NextResponse.json({ items });
}
