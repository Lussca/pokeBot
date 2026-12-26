import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

/**
 * Gera a cópia do banco que vai no deploy. O banco de trabalho usa WAL, que precisa
 * gravar em disco; na Vercel o disco é só leitura, então a cópia sai sem WAL.
 */
const SOURCE =
  process.env.POKEBOT_DB ?? fileURLToPath(new URL('../data/pokebot.db', import.meta.url));
const TARGET = fileURLToPath(new URL('../../../apps/web/data/pokebot.db', import.meta.url));

if (!existsSync(SOURCE)) {
  console.error(`Banco não encontrado: ${SOURCE}. Rode "npm run ingest" e "npm run meta" antes.`);
  process.exit(1);
}

mkdirSync(dirname(TARGET), { recursive: true });
rmSync(TARGET, { force: true });
const source = new DatabaseSync(SOURCE);
source.prepare('VACUUM INTO ?').run(TARGET);
source.close();

const copy = new DatabaseSync(TARGET);
copy.exec('PRAGMA journal_mode = DELETE');
const { cards } = copy.prepare('SELECT COUNT(*) AS cards FROM cards').get() as { cards: number };
const { decks } = copy.prepare('SELECT COUNT(*) AS decks FROM meta_archetypes').get() as {
  decks: number;
};
copy.close();

const mb = statSync(TARGET).size / 1024 / 1024;
console.log(`${TARGET}\n${cards} cartas, ${decks} arquétipos, ${mb.toFixed(1)} MB`);
if (decks === 0) console.warn('Aviso: sem dados do meta. O otimizar não funciona sem "npm run meta".');
if (mb >= 100) {
  console.error('O GitHub recusa arquivos de 100 MB ou mais.');
  process.exit(1);
}
