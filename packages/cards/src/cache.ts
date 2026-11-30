import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const CACHE_DIR = process.env.POKEBOT_CACHE ?? join(import.meta.dirname, '..', '.cache');

export function cacheFile(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._/-]/g, '_');
  return join(CACHE_DIR, `${safe}.json`);
}

export async function readCache<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(cacheFile(key), 'utf8')) as T;
  } catch {
    return null;
  }
}

export async function writeCache(key: string, value: unknown): Promise<void> {
  const file = cacheFile(key);
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(value), 'utf8');
  await rename(tmp, file);
}
