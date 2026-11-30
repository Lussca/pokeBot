import { readCache, writeCache } from './cache.ts';
import type { RawCard, SetBrief, SetDetail } from './types.ts';

const BASE = process.env.TCGDEX_BASE ?? 'https://api.tcgdex.net/v2/en';
const BASE_PT = process.env.TCGDEX_BASE_PT ?? 'https://api.tcgdex.net/v2/pt';
const CONCURRENCY = Number(process.env.TCGDEX_CONCURRENCY ?? 10);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson<T>(base: string, path: string): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(base + path, {
        headers: { 'user-agent': 'pokebot/0.1 (projeto pessoal)' },
      });
      if (res.status === 429 || res.status >= 500) {
        lastError = new Error(`HTTP ${res.status} em ${path}`);
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} em ${path}`);
      return (await res.json()) as T;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      await sleep(500 * 2 ** attempt);
    }
  }

  throw lastError ?? new Error(`falha ao buscar ${path}`);
}

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = await readCache<T>(key);
  if (hit !== null) return hit;
  const value = await loader();
  await writeCache(key, value);
  return value;
}

export function listSets(): Promise<SetBrief[]> {
  return cached('sets/index', () => fetchJson<SetBrief[]>(BASE, '/sets'));
}

export function getSet(id: string): Promise<SetDetail> {
  return cached(`sets/${id}`, () => fetchJson<SetDetail>(BASE, `/sets/${encodeURIComponent(id)}`));
}

/** Lista do set em português (apenas para pegar os nomes PT das cartas). */
export function getPtSet(id: string): Promise<SetDetail> {
  return cached(`sets-pt/${id}`, () =>
    fetchJson<SetDetail>(BASE_PT, `/sets/${encodeURIComponent(id)}`),
  );
}

export function getCard(id: string): Promise<RawCard> {
  return cached(`cards/${id}`, () =>
    fetchJson<RawCard>(BASE, `/cards/${encodeURIComponent(id)}`),
  );
}

/** Executa `fn` com concorrência limitada, preservando a ordem do resultado. */
export async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  onProgress?: (done: number, total: number) => void,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let done = 0;
  const total = items.length;

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= total) return;
      results[index] = await fn(items[index] as T, index);
      done++;
      if (onProgress && (done % 250 === 0 || done === total)) onProgress(done, total);
    }
  };

  const workers = Math.min(Math.max(1, limit), total || 1);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

export { CONCURRENCY };
