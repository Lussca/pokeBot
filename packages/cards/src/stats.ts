import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const DB_FILE =
  process.env.POKEBOT_DB ?? fileURLToPath(new URL('../data/pokebot.db', import.meta.url));

interface CountRow {
  n: number;
}

interface GroupRow {
  key: string | null;
  n: number;
}

function group(db: DatabaseSync, sql: string): GroupRow[] {
  return db.prepare(sql).all().map((row) => {
    const record = row as Record<string, unknown>;
    const key = record['key'];
    return {
      key: key === null || key === undefined ? null : String(key),
      n: Number(record['n'] ?? 0),
    };
  });
}

function count(db: DatabaseSync, sql: string): number {
  const row = db.prepare(sql).get() as CountRow | undefined;
  return Number(row?.n ?? 0);
}

function pct(part: number, total: number): string {
  if (total === 0) return '0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

function table(rows: GroupRow[], total: number): string {
  if (rows.length === 0) return '  (vazio)';
  const width = Math.max(...rows.map((row) => (row.key ?? '(nulo)').length), 4);
  return rows
    .map((row) => {
      const label = (row.key ?? '(nulo)').padEnd(width);
      return `  ${label}  ${String(row.n).padStart(6)}  ${pct(row.n, total).padStart(6)}`;
    })
    .join('\n');
}

function main(): void {
  const db = new DatabaseSync(DB_FILE, { readOnly: true });

  const total = count(db, 'SELECT COUNT(*) AS n FROM cards');
  const standard = count(db, 'SELECT COUNT(*) AS n FROM cards WHERE standard = 1');
  const run = db
    .prepare('SELECT * FROM ingest_runs ORDER BY id DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;

  console.log('═'.repeat(64));
  console.log(' RELATÓRIO DA FASE 0 — BASE DE CARTAS');
  console.log('═'.repeat(64));
  if (run) {
    console.log(`Ingestão: ${String(run['started_at'])} → ${String(run['finished_at'])}`);
    console.log(`Sets analisados: ${String(run['sets_seen'])} | desde ${String(run['since'])}`);
  }
  console.log(`Cartas no banco: ${total}`);
  console.log(`Cartas Standard: ${standard} (${pct(standard, total)} do total)`);

  console.log('\n1) Marcas de regulação (Standard)');
  const marks = group(
    db,
    `SELECT COALESCE(regulation_mark, '(sem marca)') AS key, COUNT(*) AS n
       FROM cards WHERE standard = 1 GROUP BY key ORDER BY n DESC`,
  );
  console.log(table(marks, standard));

  console.log('\n2) Cobertura de preço (Standard)');
  for (const source of ['cardmarket', 'tcgplayer']) {
    const covered = count(
      db,
      `SELECT COUNT(DISTINCT p.card_id) AS n
         FROM card_prices p JOIN cards c ON c.id = p.card_id
        WHERE c.standard = 1 AND p.source = '${source}'`,
    );
    const rows = count(db, `SELECT COUNT(*) AS n FROM card_prices WHERE source = '${source}'`);
    console.log(
      `  ${source.padEnd(11)} ${String(covered).padStart(5)} cartas (${pct(covered, standard)})  ${String(rows).padStart(6)} linhas`,
    );
  }
  const anyPrice = count(
    db,
    `SELECT COUNT(DISTINCT p.card_id) AS n
       FROM card_prices p JOIN cards c ON c.id = p.card_id
      WHERE c.standard = 1 AND p.trend IS NOT NULL`,
  );
  console.log(`  ${'qualquer'.padEnd(11)} ${String(anyPrice).padStart(5)} cartas (${pct(anyPrice, standard)}) com valor de tendência`);

  console.log('\n3) Papéis detectados (Standard)');
  const roles = group(
    db,
    `SELECT r.role AS key, COUNT(*) AS n
       FROM card_roles r JOIN cards c ON c.id = r.card_id
      WHERE c.standard = 1 GROUP BY r.role ORDER BY n DESC`,
  );
  console.log(table(roles, standard));
  const withRole = count(
    db,
    `SELECT COUNT(DISTINCT r.card_id) AS n
       FROM card_roles r JOIN cards c ON c.id = r.card_id WHERE c.standard = 1`,
  );
  console.log(`  Com ≥1 papel: ${withRole} de ${standard} (${pct(withRole, standard)})`);

  console.log('\n4) Composição (Standard)');
  const categories = group(
    db,
    `SELECT category AS key, COUNT(*) AS n FROM cards WHERE standard = 1 GROUP BY category ORDER BY n DESC`,
  );
  console.log(table(categories, standard));

  console.log('\n5) 10 cartas Standard mais caras (melhor valor disponível)');
  const expensive = db
    .prepare(
      `SELECT c.name, c.set_name, c.regulation_mark, p.source, p.currency, p.trend
         FROM cards c
         JOIN card_prices p ON p.card_id = c.id
        WHERE c.standard = 1 AND p.trend IS NOT NULL
          AND p.trend = (
            SELECT MAX(p2.trend) FROM card_prices p2 WHERE p2.card_id = c.id
          )
        GROUP BY c.id
        ORDER BY p.trend DESC
        LIMIT 10`,
    )
    .all() as Array<Record<string, unknown>>;
  for (const row of expensive) {
    const value = Number(row['trend'] ?? 0).toFixed(2);
    console.log(
      `  ${String(row['name']).padEnd(34)} ${String(row['set_name'] ?? '').padEnd(22)} ${String(row['currency'])} ${value.padStart(7)}  (${String(row['source'])})`,
    );
  }

  console.log('\n6) Sets com mais cartas Standard');
  const sets = group(
    db,
    `SELECT COALESCE(set_name, set_id) AS key, COUNT(*) AS n
       FROM cards WHERE standard = 1 GROUP BY key ORDER BY n DESC LIMIT 12`,
  );
  console.log(table(sets, standard));

  console.log('\n7) Legalidade inferida (fonte ainda não marcou o set)');
  const inferred = group(
    db,
    `SELECT COALESCE(set_name, set_id) AS key, COUNT(*) AS n
       FROM cards WHERE standard_inferred = 1 GROUP BY key ORDER BY n DESC`,
  );
  const inferredTotal = count(db, 'SELECT COUNT(*) AS n FROM cards WHERE standard_inferred = 1');
  console.log(table(inferred, inferredTotal || 1));

  db.close();
  console.log('\nOK.');
}

try {
  main();
} catch (error) {
  console.error('Falha ao gerar o relatório. Rode "npm run ingest" primeiro.');
  console.error(error);
  process.exitCode = 1;
}
