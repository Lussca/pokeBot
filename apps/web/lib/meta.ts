import { db } from './db';
import type { MetaArchetypeInput } from '@pokebot/analysis';

export interface MetaSnapshot {
  capturedAt: string | null;
  archetypes: MetaArchetypeInput[];
}

interface ArchetypeRow {
  id: number;
  name: string;
  share: number;
  cards_json: string;
}

export function loadMeta(): MetaSnapshot {
  const connection = db();

  const rows = connection
    .prepare('SELECT id, name, share, cards_json FROM meta_archetypes ORDER BY rank')
    .all() as unknown as ArchetypeRow[];

  const snapshot = connection
    .prepare('SELECT captured_at FROM meta_snapshots ORDER BY id DESC LIMIT 1')
    .get() as { captured_at?: string } | undefined;

  const archetypes: MetaArchetypeInput[] = [];
  for (const row of rows) {
    try {
      const cards = JSON.parse(row.cards_json) as MetaArchetypeInput['cards'];
      if (!Array.isArray(cards) || cards.length === 0) continue;
      archetypes.push({
        id: row.id,
        name: row.name,
        share: Number(row.share ?? 0),
        cards,
      });
    } catch {
      // snapshot corrompido: ignora o arquétipo
    }
  }

  return { capturedAt: snapshot?.captured_at ?? null, archetypes };
}
