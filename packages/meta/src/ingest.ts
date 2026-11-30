import { fileURLToPath } from 'node:url';
import { openDb } from '@pokebot/cards';
import { fetchLimitless } from './relay.ts';
import { parseArchetypeCards, parseMetaTable } from './parse.ts';

const TOP = Number(process.env.META_TOP ?? 20);
const FORCE = process.env.META_FORCE === '1';
const DB_FILE =
  process.env.POKEBOT_DB ?? fileURLToPath(new URL('../../cards/data/pokebot.db', import.meta.url));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  console.log(`Meta Limitless — top ${TOP} arquétipos (relay: ${process.env.META_RELAY ?? 'r.jina.ai'})`);

  const index = await fetchLimitless('/decks', FORCE);
  const rows = parseMetaTable(index);
  console.log(`Arquétipos encontrados: ${rows.length}`);
  if (rows.length === 0) {
    throw new Error('não encontrei a tabela de arquétipos — o layout do Limitless mudou?');
  }

  const selected = rows.slice(0, TOP);
  const cardsById = new Map<number, ReturnType<typeof parseArchetypeCards>>();

  for (const row of selected) {
    try {
      const markdown = await fetchLimitless(`/decks/${row.id}/cards`, FORCE);
      const cards = parseArchetypeCards(markdown);
      const total = cards.reduce((sum, card) => sum + card.avgQty, 0);
      console.log(
        `  ${String(row.rank).padStart(2)}. ${row.name.padEnd(28)} ${String(cards.length).padStart(2)} cartas (soma ${total.toFixed(1)})`,
      );
      if (cards.length === 0) console.warn('      ⚠ nenhuma carta extraída');
      else cardsById.set(row.id, cards);
    } catch (error) {
      console.warn(`  ✖ ${row.name}: ${String(error)}`);
    }
    await sleep(1200);
  }

  const db = openDb(DB_FILE);
  const insert = db.prepare(
    `INSERT OR REPLACE INTO meta_archetypes
       (id, name, rank, share, points, url, format, cards_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM meta_archetypes');
    for (const row of selected) {
      const cards = cardsById.get(row.id);
      if (!cards) continue;
      insert.run(
        row.id,
        row.name,
        row.rank,
        row.share,
        row.points,
        `https://limitlesstcg.com/decks/${row.id}`,
        'standard',
        JSON.stringify(cards),
        startedAt,
      );
    }
    db.prepare(
      'INSERT INTO meta_snapshots (captured_at, format, archetypes, source) VALUES (?, ?, ?, ?)',
    ).run(startedAt, 'standard', cardsById.size, 'limitlesstcg.com via r.jina.ai');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.close();

  console.log(`\nSnapshot salvo: ${cardsById.size} arquétipos · ${DB_FILE}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
