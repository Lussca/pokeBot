import { readCache, writeCache } from './cache.ts';
import type { RawCard, SetBrief, SetDetail } from './types.ts';

const BASE = process.env.TCGDEX_BASE ?? 'https://api.tcgdex.net/v2/en';
const CONCURRENCY = Number(process.env.TCGDEX_CONCURRENCY ?? 12);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson<T>(path: string): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(BASE + path, {
        headers: { 'user-agent': 'pokebot/0.1 (projeto pessoal)' },
      });
      if (res.status === 429 || res.status >= 500) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} em ${path}`);
      return (await res.json()) as T;
    } catch (error) {
      lastError = error;
      await sleep(300 * 2 ** attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = await readCache<T>(key);
  if (hit !== null) return hit;
  const value = await loader();
  await writeCache(key, value);
  return value;
}

export function listSets(): Promise<SetBrief[]> {
  return cached('sets/index', () => fetchJson<SetBrief[]>('/sets'));
}

export function getSet(id: string): Promise<SetDetail> {
  return cached(`sets/${id}`, () => fetchJson<SetDetail>(`/sets/${encodeURIComponent(id)}`));
}

export function getCard(id: string): Promise<RawCard> {
  return cached(`cards/${id}`, () => fetchJson<RawCard>(`/cards/${encodeURIComponent(id)}`));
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
