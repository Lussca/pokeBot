import { NextResponse } from 'next/server';
import { imageUrl, searchCards } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request): NextResponse {
  const url = new URL(request.url);
  const categoryParam = url.searchParams.get('category');
  const category =
    categoryParam === 'pokemon' || categoryParam === 'trainer' || categoryParam === 'energy'
      ? categoryParam
      : undefined;

  const { items, total } = searchCards({
    q: url.searchParams.get('q') ?? undefined,
    category,
    stage: url.searchParams.get('stage') ?? undefined,
    trainerType: url.searchParams.get('trainerType') ?? undefined,
    standardOnly: url.searchParams.get('standardOnly') !== 'false',
    limit: Number(url.searchParams.get('limit') ?? 36),
    offset: Number(url.searchParams.get('offset') ?? 0),
  });

  return NextResponse.json({
    total,
    items: items.map((item) => ({
      ...item,
      image: imageUrl(item.imageBase),
      imageBase: undefined,
    })),
  });
}
