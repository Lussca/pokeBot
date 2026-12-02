import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { resolve } from 'node:path';
import { clusterCardIdentities } from '@pokebot/rules';

export interface SearchFilters {
  q?: string;
  category?: 'pokemon' | 'trainer' | 'energy';
  stage?: string;
  trainerType?: string;
  standardOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface CardRow {
  id: string;
  name: string;
  namePt: string | null;
  imageBase: string | null;
  setId: string | null;
  setCode: string | null;
  localId: string | null;
  setName: string | null;
  category: 'pokemon' | 'trainer' | 'energy';
  trainerType: string | null;
  stage: string | null;
  regulationMark: string | null;
  standard: boolean;
  usd: number | null;
  eur: number | null;
  printings: number;
}

const DB_FILE =
  process.env.POKEBOT_DB ??
  resolve(process.cwd(), '..', '..', 'packages', 'cards', 'data', 'pokebot.db');

let cached: DatabaseSync | null = null;

export function db(): DatabaseSync {
  if (!cached) cached = new DatabaseSync(DB_FILE, { readOnly: true });
  return cached;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function buildWhere(filters: SearchFilters): { sql: string; params: SQLInputValue[] } {
  const clauses: string[] = [];
  const params: SQLInputValue[] = [];

  if (filters.standardOnly !== false) {
    // Uma carta é legal se qualquer impressão dela for legal (reimpressão vale).
    clauses.push(
      '(c.standard = 1 OR c.name IN (SELECT name FROM cards WHERE standard = 1))',
    );
  }
  if (filters.q && filters.q.trim() !== '') {
    clauses.push("(c.name LIKE ? ESCAPE '\\' OR c.name_pt LIKE ? ESCAPE '\\')");
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    params.push(pattern, pattern);
  }
  if (filters.category) {
    clauses.push('c.category = ?');
    params.push(filters.category);
  }
  if (filters.stage) {
    clauses.push('c.stage = ?');
    params.push(filters.stage);
  }
  if (filters.trainerType) {
    clauses.push('c.trainer_type = ?');
    params.push(filters.trainerType);
  }

  return { sql: clauses.length > 0 ? clauses.join(' AND ') : '1 = 1', params };
}

export function searchCards(filters: SearchFilters): { items: CardRow[]; total: number } {
  const connection = db();
  const where = buildWhere(filters);
  const limit = Math.min(Math.max(filters.limit ?? 40, 1), 120);
  const offset = Math.max(filters.offset ?? 0, 0);

  const totalRow = connection
    .prepare(`SELECT COUNT(DISTINCT c.name) AS n FROM cards c WHERE ${where.sql}`)
    .get(...where.params) as { n: number } | undefined;

  const rows = connection
    .prepare(
      `WITH filtered AS (
         SELECT c.id, c.name, c.name_pt, c.image_base, c.set_id, c.set_code, c.local_id, c.set_name, c.category,
                c.trainer_type, c.stage, c.regulation_mark, c.standard,
                (SELECT MIN(p.trend) FROM card_prices p
                  WHERE p.card_id = c.id AND p.source = 'tcgplayer' AND p.trend IS NOT NULL) AS usd,
                (SELECT MIN(p.trend) FROM card_prices p
                  WHERE p.card_id = c.id AND p.source = 'cardmarket' AND p.trend IS NOT NULL) AS eur,
                ROW_NUMBER() OVER (PARTITION BY c.name ORDER BY c.standard DESC, c.set_id DESC) AS rn,
                COUNT(*) OVER (PARTITION BY c.name) AS printings
           FROM cards c
          WHERE ${where.sql}
       )
       SELECT * FROM filtered WHERE rn = 1 ORDER BY name LIMIT ? OFFSET ?`,
    )
    .all(...where.params, limit, offset) as Array<Record<string, unknown>>;

  const items: CardRow[] = rows.map((row) => ({
    id: String(row['id']),
    name: String(row['name']),
    namePt: row['name_pt'] ? String(row['name_pt']) : null,
    imageBase: row['image_base'] ? String(row['image_base']) : null,
    setId: row['set_id'] ? String(row['set_id']) : null,
    setCode: row['set_code'] ? String(row['set_code']) : null,
    localId: row['local_id'] ? String(row['local_id']) : null,
    setName: row['set_name'] ? String(row['set_name']) : null,
    category: String(row['category']) as CardRow['category'],
    trainerType: row['trainer_type'] ? String(row['trainer_type']) : null,
    stage: row['stage'] ? String(row['stage']) : null,
    regulationMark: row['regulation_mark'] ? String(row['regulation_mark']) : null,
    standard: Number(row['standard']) === 1,
    usd: row['usd'] === null ? null : Number(row['usd']),
    eur: row['eur'] === null ? null : Number(row['eur']),
    printings: Number(row['printings'] ?? 1),
  }));

  // Conta edições por identidade (nome + efeito), não por nome.
  fillPrintingCounts(connection, items);

  return { items, total: Number(totalRow?.n ?? 0) };
}

/** `printings` = número de impressões da mesma carta (mesmo nome + efeito). */
function fillPrintingCounts(connection: DatabaseSync, items: CardRow[]): void {
  if (items.length === 0) return;

  const names = [...new Set(items.map((item) => item.name))];
  const placeholders = names.map(() => '?').join(', ');
  const related = connection
    .prepare(
      `SELECT id, name, category, hp, stage, evolves_from, trainer_type, energy_type, text, attacks, abilities
         FROM cards WHERE name IN (${placeholders})`,
    )
    .all(...names) as Array<Record<string, unknown>>;

  const clusters = clusterRows(related);
  const counts = new Map<string, number>();
  for (const row of related) {
    const cluster = clusters.get(String(row['id']));
    if (!cluster) continue;
    counts.set(cluster, (counts.get(cluster) ?? 0) + 1);
  }

  for (const item of items) {
    const cluster = clusters.get(item.id);
    item.printings = cluster ? (counts.get(cluster) ?? 1) : 1;
  }
}

/** @deprecated use `cardImageUrl` de `lib/images.ts`. */
export function imageUrl(base: string | null, size: 'low' | 'high' = 'low'): string | null {
  return base ? `${base}/${size}.webp` : null;
}

export interface PrintingRow {
  id: string;
  name: string;
  namePt: string | null;
  imageBase: string | null;
  setId: string | null;
  setCode: string | null;
  localId: string | null;
  setName: string | null;
  category: 'pokemon' | 'trainer' | 'energy';
  regulationMark: string | null;
  standard: boolean;
  standardInferred: boolean;
  rarity: string | null;
  usd: number | null;
  eur: number | null;
  /** true quando é a mesma carta (nome + efeito) da impressão de referência. */
  sameCard: boolean;
  /** true quando alguma impressão desta carta (mesmo efeito) é Standard. */
  cardLegal: boolean;
}

export interface PrintingReference {
  setCode?: string | null;
  localId?: string | null;
}

/** Compara números de coleção ignorando zeros à esquerda ("001" == "1"). */
function normalizeLocalId(value: string): string {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? String(Number(trimmed)) : trimmed.toLowerCase();
}

function sameSetLocal(
  row: Record<string, unknown>,
  reference: PrintingReference,
): boolean {
  const setCode = reference.setCode ? String(reference.setCode).trim().toUpperCase() : '';
  const localId = reference.localId ? normalizeLocalId(String(reference.localId)) : '';
  if (!setCode || !localId) return false;
  const rowSet = row['set_code'] ? String(row['set_code']).trim().toUpperCase() : '';
  const rowLocal = row['local_id'] ? normalizeLocalId(String(row['local_id'])) : '';
  return rowSet === setCode && rowLocal === localId;
}

/** Campos usados para decidir se duas impressões são a mesma carta. */
function identityFieldsOfRow(row: Record<string, unknown>): {
  name: string;
  category: string;
  hp: number | null;
  stage: string | null;
  evolvesFrom: string | null;
  trainerType: string | null;
  energyType: string | null;
  text: string;
} {
  return {
    name: row['name'] ? String(row['name']) : '',
    category: row['category'] ? String(row['category']) : '',
    hp: row['hp'] === null || row['hp'] === undefined ? null : Number(row['hp']),
    stage: row['stage'] ? String(row['stage']) : null,
    evolvesFrom: row['evolves_from'] ? String(row['evolves_from']) : null,
    trainerType: row['trainer_type'] ? String(row['trainer_type']) : null,
    energyType: row['energy_type'] ? String(row['energy_type']) : null,
    text: row['text'] ? String(row['text']) : '',
  };
}

/** id da carta -> id do grupo de identidade (mesma carta). */
function clusterRows(rows: readonly Record<string, unknown>[]): Map<string, string> {
  return clusterCardIdentities(
    rows.map((row) => ({ id: String(row['id']), ...identityFieldsOfRow(row) })),
  );
}

/**
 * Impressões da MESMA carta (nome + efeito). Cartas diferentes que só
 * compartilham o nome (ex.: os vários Victini) não entram.
 */
export function listPrintings(name: string, reference?: PrintingReference): PrintingRow[] {
  // Energia básica aparece com dois nomes na base ("Fire Energy" / "Basic Fire Energy").
  const base = name.replace(/^Basic\s+/i, '').trim();
  const alias = `Basic ${base}`;

  const rows = db()
    .prepare(
      `SELECT c.id, c.name, c.name_pt, c.image_base, c.set_id, c.set_code, c.local_id, c.set_name, c.category,
              c.hp, c.stage, c.evolves_from, c.trainer_type, c.energy_type, c.text, c.attacks, c.abilities,
              c.regulation_mark, c.standard, c.standard_inferred, c.rarity,
              (SELECT MIN(p.trend) FROM card_prices p
                WHERE p.card_id = c.id AND p.source = 'tcgplayer' AND p.trend IS NOT NULL) AS usd,
              (SELECT MIN(p.trend) FROM card_prices p
                WHERE p.card_id = c.id AND p.source = 'cardmarket' AND p.trend IS NOT NULL) AS eur
         FROM cards c
        WHERE c.name = ? COLLATE NOCASE OR c.name_pt = ? COLLATE NOCASE
           OR c.name = ? COLLATE NOCASE OR c.name_pt = ? COLLATE NOCASE
           OR c.name = ? COLLATE NOCASE OR c.name_pt = ? COLLATE NOCASE
        ORDER BY c.standard DESC, c.regulation_mark DESC, c.set_code, c.local_id`,
    )
    .all(name, name, base, base, alias, alias) as Array<Record<string, unknown>>;

  const clusters = clusterRows(rows);

  const referenced =
    reference && reference.setCode && reference.localId
      ? rows.find((row) => sameSetLocal(row, reference))
      : undefined;
  // Sem referência (ou referência não encontrada), usa a impressão preferida
  // (a primeira da ordenação: Standard primeiro).
  const targetId = referenced
    ? clusters.get(String(referenced['id']))
    : rows[0]
      ? clusters.get(String(rows[0]['id']))
      : undefined;

  const legalClusters = new Set<string>();
  for (const row of rows) {
    if (Number(row['standard']) !== 1) continue;
    const cluster = clusters.get(String(row['id']));
    if (cluster) legalClusters.add(cluster);
  }

  // Mesma carta primeiro; demais cartas com o mesmo nome ficam no fim, marcadas.
  return [...rows]
    .sort((a, b) => {
      const aSame = clusters.get(String(a['id'])) === targetId ? 1 : 0;
      const bSame = clusters.get(String(b['id'])) === targetId ? 1 : 0;
      return bSame - aSame;
    })
    .map((row) => {
      const cluster = clusters.get(String(row['id']));
      return {
        id: String(row['id']),
        name: String(row['name']),
        namePt: row['name_pt'] ? String(row['name_pt']) : null,
        imageBase: row['image_base'] ? String(row['image_base']) : null,
        setId: row['set_id'] ? String(row['set_id']) : null,
        setCode: row['set_code'] ? String(row['set_code']) : null,
        localId: row['local_id'] ? String(row['local_id']) : null,
        setName: row['set_name'] ? String(row['set_name']) : null,
        category: String(row['category']) as PrintingRow['category'],
        regulationMark: row['regulation_mark'] ? String(row['regulation_mark']) : null,
        standard: Number(row['standard']) === 1,
        standardInferred: Number(row['standard_inferred']) === 1,
        rarity: row['rarity'] ? String(row['rarity']) : null,
        usd: row['usd'] === null ? null : Number(row['usd']),
        eur: row['eur'] === null ? null : Number(row['eur']),
        sameCard: cluster !== undefined && cluster === targetId,
        cardLegal: cluster !== undefined && legalClusters.has(cluster),
      };
    });
}
