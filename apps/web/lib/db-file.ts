import { existsSync } from 'node:fs';
import { join } from 'node:path';

const LOCAL = join(process.cwd(), '..', '..', 'packages', 'cards', 'data', 'pokebot.db');
/** Cópia enxuta que vai no deploy (gerada por `npm run deploy-db`). */
const DEPLOYED = join(process.cwd(), 'data', 'pokebot.db');

export function dbFile(): string {
  return process.env.POKEBOT_DB ?? (existsSync(LOCAL) ? LOCAL : DEPLOYED);
}
