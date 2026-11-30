import type { Playbook } from './types.ts';

const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ENTRIES = 50;

const store = new Map<string, { at: number; value: Playbook }>();

export function getCached(key: string): Playbook | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

export function setCached(key: string, value: Playbook): void {
  if (store.size >= MAX_ENTRIES) {
    const oldest = [...store.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) store.delete(oldest[0]);
  }
  store.set(key, { at: Date.now(), value });
}
