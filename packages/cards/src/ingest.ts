import { fileURLToPath } from 'node:url';
import { CONCURRENCY, getCard, getSet, listSets, mapPool } from './tcgdex.ts';
import { normalizeCard } from './normalize.ts';
import { detectRoles } from './roles.ts';
import { openDb, replaceCards, type IngestRow } from './db.ts';

const SINCE = process.env.INGEST_SINCE ?? '2023-01-01';
const DB_FILE =
  process.env.POKEBOT_DB ?? fileURLToPath(new URL('../data/pokebot.db', import.meta.url));

function logProgress(label: string): (done: number, total: number) => void {
  return (done, total) => {
    const pct = ((done / total) * 100).toFixed(0).padStart(3);
    process.stdout.write(`\r${label} ${done}/${total} (${pct}%)`);
  };
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  console.log(`Ingestão TCGdex — sets desde ${SINCE} — banco: ${DB_FILE}`);

  const index = await listSets();
  console.log(`Sets no índice: ${index.length}`);

  const setDetails = await mapPool(index.map((set) => set.id), 8, getSet, logProgress('sets'));
  process.stdout.write('\n');

  const selected = setDetails.filter(
    (set) => set.serie?.id !== 'tcgp' && (!set.releaseDate || set.releaseDate >= SINCE),
  );
  const withoutDate = selected.filter((set) => !set.releaseDate).length;
  console.log(
    `Sets selecionados: ${selected.length} (sem data de lançamento: ${withoutDate})`,
  );

  const briefs = new Map<string, string>();
  for (const set of selected) {
    for (const card of set.cards ?? []) briefs.set(card.id, card.name);
  }
  const setCodes = new Map<string, string>();
  for (const set of selected) {
    const code = set.abbreviation?.official;
    if (code) setCodes.set(set.id, code);
  }
  const cardIds = [...briefs.keys()];
  console.log(`Cartas a baixar: ${cardIds.length}`);

  const raws = await mapPool(cardIds, CONCURRENCY, getCard, logProgress('cartas'));
  process.stdout.write('\n');

  const rows: IngestRow[] = [];
  let failed = 0;
  for (let i = 0; i < raws.length; i++) {
    const raw = raws[i];
    if (!raw) {
      failed++;
      continue;
    }
    try {
      const { card, prices } = normalizeCard(raw);
      if (card.setId) card.setCode = setCodes.get(card.setId) ?? null;
      rows.push({ card, prices, roles: detectRoles(card) });
    } catch (error) {
      failed++;
      console.warn(`\nFalha ao normalizar ${cardIds[i]}: ${String(error)}`);
    }
  }

  const db = openDb(DB_FILE);
  replaceCards(db, rows);
  const standard = rows.filter((row) => row.card.standard).length;

  db.prepare(
    `INSERT INTO ingest_runs (started_at, finished_at, sets_seen, cards_seen, cards_kept, since)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(startedAt, new Date().toISOString(), selected.length, cardIds.length, rows.length, SINCE);

  const prices = rows.reduce((sum, row) => sum + row.prices.length, 0);
  const withRole = rows.filter((row) => row.roles.length > 0).length;
  db.close();

  console.log('');
  console.log(`Cartas ingeridas: ${rows.length} (falhas: ${failed})`);
  console.log(`  → Standard: ${standard}`);
  console.log(`Linhas de preço: ${prices}`);
  console.log(`Cartas com papel detectado: ${withRole}`);
  console.log(`Banco: ${DB_FILE}`);
  console.log('Rode "npm run stats" para o relatório da Fase 0.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
