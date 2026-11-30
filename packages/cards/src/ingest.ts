import { fileURLToPath } from 'node:url';
import { CONCURRENCY, getCard, getPtSet, getSet, listSets, mapPool } from './tcgdex.ts';
import type { SetDetail } from './types.ts';
import { normalizeCard } from './normalize.ts';
import { detectRoles } from './roles.ts';
import { openDb, replaceCards, type IngestRow } from './db.ts';
import { computeStandard } from './standard.ts';
import { TEXT_OVERRIDES } from './overrides.ts';

const SINCE = process.env.INGEST_SINCE ?? '1990-01-01';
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
  const setDates = new Map<string, string | null>();
  const setSeries = new Map<string, string | null>();
  for (const set of selected) {
    const code = set.abbreviation?.official;
    if (code) setCodes.set(set.id, code);
    setDates.set(set.id, set.releaseDate ?? null);
    setSeries.set(set.id, set.serie?.id ?? null);
  }
  const cardIds = [...briefs.keys()];
  console.log(`Cartas a baixar: ${cardIds.length}`);

  // Nomes em português (a lista PT do set usa os mesmos ids das cartas).
  const ptSets = await mapPool(
    selected.map((set) => set.id),
    6,
    async (id): Promise<SetDetail> => {
      try {
        return await getPtSet(id);
      } catch {
        return { id, name: '', cards: [] };
      }
    },
    logProgress('sets pt'),
  );
  process.stdout.write('\n');
  const ptNames = new Map<string, string>();
  for (const set of ptSets) {
    for (const card of set.cards ?? []) {
      if (card.name) ptNames.set(card.id, card.name);
    }
  }
  console.log(`Nomes em pt-BR: ${ptNames.size}`);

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
      card.namePt = ptNames.get(card.id) ?? null;
      const override = TEXT_OVERRIDES[card.name];
      if (override && card.text.trim() === '') {
        card.text = override;
        card.effect = override;
      }
      if (card.setId) {
        card.setCode = setCodes.get(card.setId) ?? null;
        card.releaseDate = setDates.get(card.setId) ?? null;
        card.serieId = setSeries.get(card.setId) ?? null;
      }
      rows.push({ card, prices, roles: detectRoles(card) });
    } catch (error) {
      failed++;
      console.warn(`\nFalha ao normalizar ${cardIds[i]}: ${String(error)}`);
    }
  }

  const computed = computeStandard(
    rows.map(({ card }) => ({
      standard: card.standard,
      regulationMark: card.regulationMark,
      releaseDate: card.releaseDate,
      isBasicEnergy: card.category === 'energy' && card.energyType === 'Normal',
      setId: card.setId,
      serieId: card.serieId,
    })),
  );
  rows.forEach((row, index) => {
    const value = computed.standard[index] ?? row.card.standard;
    if (value && !row.card.standard) row.card.standardInferred = true;
    row.card.standard = value;
  });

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
  console.log(
    `  → marcas ativas: ${computed.activeMarks.join(', ') || '—'} · início da janela: ${computed.cutoff ?? '—'}`,
  );
  console.log(`  → legalidade inferida (fonte atrasada): ${computed.inferred}`);
  console.log(`Linhas de preço: ${prices}`);
  console.log(`Cartas com papel detectado: ${withRole}`);
  console.log(`Banco: ${DB_FILE}`);
  console.log('Rode "npm run stats" para o relatório da Fase 0.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
