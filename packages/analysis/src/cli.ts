import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDeckList } from '@pokebot/rules';
import { resolveDeckList } from './resolve.ts';
import { buildDeckReport } from './report.ts';
import { formatReport } from './format.ts';
import { openSqliteStore } from './store.ts';

const DB_FILE =
  process.env.POKEBOT_DB ?? fileURLToPath(new URL('../../cards/data/pokebot.db', import.meta.url));

async function readAll(path: string): Promise<string> {
  if (path === '-' || path === '') {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  }
  // npm roda o script com cwd do workspace; INIT_CWD é de onde o comando foi chamado.
  const base = process.env.INIT_CWD ?? process.cwd();
  const file = isAbsolute(path) ? path : resolve(base, path);
  return readFile(file, 'utf8');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const path = args.find((arg) => !arg.startsWith('--')) ?? '-';

  const raw = await readAll(path);
  const list = parseDeckList(raw);
  const store = openSqliteStore(DB_FILE);
  const { entries, warnings } = resolveDeckList(list, store);
  const report = buildDeckReport(entries, store, warnings);

  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(formatReport(report));
}

main().catch((error: unknown) => {
  console.error('Falha ao analisar a lista.');
  console.error(error);
  process.exitCode = 1;
});
