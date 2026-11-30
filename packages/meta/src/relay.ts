import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const RELAY = (process.env.META_RELAY ?? 'https://r.jina.ai/').replace(/\/+$/, '');
const BASE = (process.env.META_BASE ?? 'https://limitlesstcg.com').replace(/\/+$/, '');
const CACHE_DIR = process.env.META_CACHE ?? join(import.meta.dirname, '..', '.cache');
const TTL_MS = 60 * 60 * 1000;

/**
 * Busca uma página do Limitless através do relay (r.jina.ai por padrão),
 * porque a rede local bloqueia limitlesstcg.com. Cacheia em disco por 1h.
 */
export async function fetchLimitless(path: string, force = false): Promise<string> {
  const target = `${BASE}${path}`;
  const file = join(CACHE_DIR, `${createHash('sha1').update(target).digest('hex')}.md`);

  if (!force) {
    try {
      const info = await stat(file);
      if (Date.now() - info.mtimeMs < TTL_MS) {
        return await readFile(file, 'utf8');
      }
    } catch {
      // sem cache: segue para a rede
    }
  }

  const response = await fetch(`${RELAY}/${target}`, {
    headers: { 'user-agent': 'pokebot/0.1 (projeto pessoal)' },
  });
  if (!response.ok) {
    throw new Error(`relay respondeu ${response.status} em ${path}`);
  }

  const text = await response.text();
  if (!text.includes('Markdown Content:')) {
    throw new Error(`resposta inesperada do relay em ${path}`);
  }

  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text, 'utf8');
  return text;
}
