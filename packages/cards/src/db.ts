import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { NormalizedCard, PriceRow } from './types.ts';
import type { DetectedRole } from './roles.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS cards (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  name_pt         TEXT,
  local_id        TEXT,
  set_id          TEXT,
  set_name        TEXT,
  set_code        TEXT,
  serie_id        TEXT,
  category        TEXT NOT NULL,
  trainer_type    TEXT,
  energy_type     TEXT,
  stage           TEXT,
  evolves_from    TEXT,
  suffix          TEXT,
  hp              INTEGER,
  retreat         INTEGER,
  types           TEXT,
  attacks         TEXT,
  abilities       TEXT,
  effect          TEXT,
  regulation_mark TEXT,
  standard        INTEGER NOT NULL DEFAULT 0,
  standard_inferred INTEGER NOT NULL DEFAULT 0,
  expanded        INTEGER NOT NULL DEFAULT 0,
  rarity          TEXT,
  image_base      TEXT,
  release_date    TEXT,
  text            TEXT,
  updated_at      TEXT,
  source          TEXT,
  source_id       TEXT,
  source_updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_cards_standard ON cards(standard);
CREATE INDEX IF NOT EXISTS idx_cards_name ON cards(name);
CREATE INDEX IF NOT EXISTS idx_cards_name_pt ON cards(name_pt);
CREATE INDEX IF NOT EXISTS idx_cards_set ON cards(set_id);

CREATE TABLE IF NOT EXISTS card_prices (
  card_id    TEXT NOT NULL,
  source     TEXT NOT NULL,
  variant    TEXT NOT NULL,
  currency   TEXT NOT NULL,
  low        REAL,
  trend      REAL,
  avg        REAL,
  updated_at TEXT,
  PRIMARY KEY (card_id, source, variant)
);

CREATE INDEX IF NOT EXISTS idx_prices_source ON card_prices(source);

CREATE TABLE IF NOT EXISTS card_roles (
  card_id    TEXT NOT NULL,
  role       TEXT NOT NULL,
  confidence REAL NOT NULL,
  PRIMARY KEY (card_id, role)
);

CREATE INDEX IF NOT EXISTS idx_roles_role ON card_roles(role);

CREATE TABLE IF NOT EXISTS ingest_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  sets_seen  INTEGER,
  cards_seen INTEGER,
  cards_kept INTEGER,
  since      TEXT,
  notes      TEXT
);

CREATE TABLE IF NOT EXISTS meta_archetypes (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  rank       INTEGER,
  share      REAL,
  points     INTEGER,
  url        TEXT,
  format     TEXT,
  cards_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meta_snapshots (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  captured_at TEXT NOT NULL,
  format      TEXT,
  archetypes  INTEGER,
  source      TEXT
);

CREATE TABLE IF NOT EXISTS sync_state (
  source         TEXT PRIMARY KEY,
  last_set       TEXT,
  remaining_hour INTEGER,
  remaining_day  INTEGER,
  updated_at     TEXT,
  notes          TEXT
);
`;

/** Adiciona uma coluna se o banco antigo ainda não a tiver. */
function ensureColumn(db: DatabaseSync, table: string, column: string, type: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

export function openDb(file: string): DatabaseSync {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  // Migração para bancos criados antes da integração com outras fontes.
  ensureColumn(db, 'cards', 'source', 'TEXT');
  ensureColumn(db, 'cards', 'source_id', 'TEXT');
  ensureColumn(db, 'cards', 'source_updated_at', 'TEXT');
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_state (
      source         TEXT PRIMARY KEY,
      last_set       TEXT,
      remaining_hour INTEGER,
      remaining_day  INTEGER,
      updated_at     TEXT,
      notes          TEXT
    );
  `);
  return db;
}

export interface IngestRow {
  card: NormalizedCard;
  prices: PriceRow[];
  roles: DetectedRole[];
}

export function replaceCards(db: DatabaseSync, rows: readonly IngestRow[]): void {
  const insertCard = db.prepare(`
    INSERT INTO cards (
      id, name, name_pt, local_id, set_id, set_name, set_code, serie_id, category, trainer_type, energy_type,
      stage, evolves_from, suffix, hp, retreat, types, attacks, abilities, effect,
      regulation_mark, standard, standard_inferred, expanded, rarity, image_base,
      release_date, text, updated_at, source, source_id, source_updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'tcgdex', NULL, ?)
  `);
  const insertPrice = db.prepare(`
    INSERT OR REPLACE INTO card_prices
      (card_id, source, variant, currency, low, trend, avg, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRole = db.prepare(`
    INSERT OR REPLACE INTO card_roles (card_id, role, confidence) VALUES (?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM card_roles; DELETE FROM card_prices; DELETE FROM cards;');
    for (const { card, prices, roles } of rows) {
      insertCard.run(
        card.id,
        card.name,
        card.namePt,
        card.localId,
        card.setId,
        card.setName,
        card.setCode,
        card.serieId,
        card.category,
        card.trainerType,
        card.energyType,
        card.stage,
        card.evolvesFrom,
        card.suffix,
        card.hp,
        card.retreat,
        JSON.stringify(card.types),
        JSON.stringify(card.attacks),
        JSON.stringify(card.abilities),
        card.effect,
        card.regulationMark,
        card.standard ? 1 : 0,
        card.standardInferred ? 1 : 0,
        card.expanded ? 1 : 0,
        card.rarity,
        card.imageBase,
        card.releaseDate,
        card.text,
        card.updatedAt,
        card.updatedAt,
      );
      for (const price of prices) {
        insertPrice.run(
          price.cardId,
          price.source,
          price.variant,
          price.currency,
          price.low,
          price.trend,
          price.avg,
          price.updatedAt,
        );
      }
      for (const role of roles) {
        insertRole.run(card.id, role.role, role.confidence);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
