import type { MetaCard, MetaRow } from './types.ts';

const META_ROW =
  /^\|\s*(\d+)\s*\|.*?\[([^\]]+)\]\((https:\/\/limitlesstcg\.com\/decks\/(\d+))\)\s*\|\s*([\d,]+)\s*\|\s*([\d.]+)%\s*\|/;

/** Lê a tabela de arquétipos da página /decks do Limitless (markdown via relay). */
export function parseMetaTable(markdown: string): MetaRow[] {
  const rows: MetaRow[] = [];
  const seen = new Set<number>();

  for (const line of markdown.split('\n')) {
    const match = META_ROW.exec(line);
    if (!match) continue;
    const id = Number(match[4]);
    if (seen.has(id)) continue;
    seen.add(id);
    rows.push({
      rank: Number(match[1]),
      name: (match[2] ?? '').trim(),
      id,
      points: Number((match[5] ?? '0').replace(/,/g, '')),
      share: Number(match[6]) / 100,
    });
  }

  return rows;
}

const CARD_ENTRY =
  /\[\s*([0-9]+(?:\.[0-9]+)?)\s+([^\[\]\n]+?)(?:!\[Image \d+: [A-Z0-9]+\]\([^)]*\))?\]\((https:\/\/limitlesstcg\.com\/cards\/([A-Z0-9]+)\/(\d+))\)/g;

/**
 * Lê a seção "Average card counts" da página do arquétipo: média de cópias
 * por carta (impressões diferentes do mesmo nome são somadas).
 */
export function parseArchetypeCards(markdown: string): MetaCard[] {
  const start = markdown.indexOf('Average card counts');
  if (start < 0) return [];

  const nextHeading = markdown.indexOf('\n## ', start + 10);
  const section = markdown.slice(start, nextHeading === -1 ? undefined : nextHeading);

  const byName = new Map<string, MetaCard>();
  CARD_ENTRY.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = CARD_ENTRY.exec(section)) !== null) {
    const avgQty = Number(match[1]);
    const name = (match[2] ?? '').trim().replace(/\s+/g, ' ');
    if (!Number.isFinite(avgQty) || name === '') continue;

    const key = name.toLowerCase();
    const current = byName.get(key);
    if (current) {
      current.avgQty += avgQty;
      continue;
    }
    byName.set(key, {
      name,
      avgQty,
      setCode: match[4] ?? '',
      localId: match[5] ?? '',
    });
  }

  return [...byName.values()].sort((a, b) => b.avgQty - a.avgQty);
}
