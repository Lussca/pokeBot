import { DatabaseSync } from 'node:sqlite';
import { cardFingerprint, normalizeCardName } from '@pokebot/rules';
import type { CardCategory } from '@pokebot/rules';

export interface CardRecord {
  id: string;
  name: string;
  namePt: string | null;
  category: CardCategory;
  stage: string | null;
  evolvesFrom: string | null;
  trainerType: string | null;
  energyType: string | null;
  regulationMark: string | null;
  standard: boolean;
  standardInferred: boolean;
  expanded: boolean;
  rarity: string | null;
  setCode: string | null;
  localId: string | null;
  setId: string | null;
  setName: string | null;
  imageBase: string | null;
  hp: number | null;
  text: string;
  attacks: Array<{ cost?: string[] }>;
  /** Identidade funcional (reimpressões compartilham). Calculada na leitura do banco. */
  fingerprint?: string;
}

export interface PriceInfo {
  source: string;
  currency: string;
  value: number;
}

export interface CardFlags {
  isBasicEnergy: boolean;
  isAceSpec: boolean;
  isRadiant: boolean;
  isPrismStar: boolean;
}

export interface CardStore {
  byId(id: string): CardRecord | undefined;
  bySetLocal(setCode: string, localId: string): CardRecord | undefined;
  byName(name: string): CardRecord[];
  rolesOf(cardId: string): string[];
  pricesOf(cardId: string): PriceInfo[];
  flagsOf(card: CardRecord): CardFlags;
  /** Uma carta é legal se uma impressão da MESMA carta (nome + efeito) for legal. */
  isCardLegal(card: CardRecord): boolean;
  /** Nomes de cartas Standard que têm determinado papel (para exemplos nos avisos). */
  examplesOfRole(role: string): string[];
}

/** Compara números de coleção ignorando zeros à esquerda ("001" == "1"). */
export function normalizeLocalId(localId: string): string {
  const trimmed = localId.trim();
  return /^\d+$/.test(trimmed) ? String(Number(trimmed)) : trimmed.toLowerCase();
}

function setLocalKey(setCode: string, localId: string): string {
  return `${setCode.trim().toUpperCase()}:${normalizeLocalId(localId)}`;
}

function parseAttacks(raw: string | null): Array<{ cost?: string[] }> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => ({
        cost: Array.isArray(item['cost']) ? (item['cost'] as string[]) : [],
      }));
  } catch {
    return [];
  }
}

export function createStore(
  cards: readonly CardRecord[],
  rolesByCard: ReadonlyMap<string, readonly string[]>,
  pricesByCard: ReadonlyMap<string, readonly PriceInfo[]>,
): CardStore {
  const byId = new Map<string, CardRecord>();
  const bySetLocal = new Map<string, CardRecord>();
  const byName = new Map<string, CardRecord[]>();
  const byNamePt = new Map<string, CardRecord[]>();

  const aceSpecNames = new Set<string>();
  const radiantNames = new Set<string>();
  const prismNames = new Set<string>();
  const legalIdentities = new Set<string>();
  const roleExamples = new Map<string, Set<string>>();

  for (const card of cards) {
    byId.set(card.id, card);
    if (card.setCode && card.localId) {
      bySetLocal.set(setLocalKey(card.setCode, card.localId), card);
    }
    const key = normalizeCardName(card.name);
    const group = byName.get(key) ?? [];
    group.push(card);
    byName.set(key, group);

    if (card.namePt) {
      const keyPt = normalizeCardName(card.namePt);
      if (keyPt !== key) {
        const groupPt = byNamePt.get(keyPt) ?? [];
        groupPt.push(card);
        byNamePt.set(keyPt, groupPt);
      }
    }

    if (card.standard) legalIdentities.add(identityOf(card));

    if (card.standard) {
      for (const role of rolesByCard.get(card.id) ?? []) {
        const names = roleExamples.get(role) ?? new Set<string>();
        names.add(card.name);
        roleExamples.set(role, names);
      }
    }

    const rarity = card.rarity ?? '';
    if (rarity.includes('ACE SPEC')) aceSpecNames.add(key);
    if (rarity.includes('Radiant') || card.name.startsWith('Radiant ')) radiantNames.add(key);
    if (rarity.includes('Prism') || card.name.includes('◇')) prismNames.add(key);
  }

  return {
    byId: (id) => byId.get(id),
    bySetLocal: (setCode, localId) => bySetLocal.get(setLocalKey(setCode, localId)),
    byName: (name) =>
      byName.get(normalizeCardName(name)) ?? byNamePt.get(normalizeCardName(name)) ?? [],
    rolesOf: (cardId) => [...(rolesByCard.get(cardId) ?? [])],
    pricesOf: (cardId) => [...(pricesByCard.get(cardId) ?? [])],
    isCardLegal: (card) => card.standard || legalIdentities.has(identityOf(card)),
    examplesOfRole: (role) => [...(roleExamples.get(role) ?? [])].sort(),
    flagsOf: (card) => {
      const key = normalizeCardName(card.name);
      return {
        isBasicEnergy: card.category === 'energy' && card.energyType === 'Normal',
        isAceSpec: aceSpecNames.has(key),
        isRadiant: radiantNames.has(key),
        isPrismStar: prismNames.has(key),
      };
    },
  };
}

/** Identidade da carta; usa a pré-calculada do banco ou deriva dos campos. */
function identityOf(card: CardRecord): string {
  return (
    card.fingerprint ??
    cardFingerprint({
      name: card.name,
      category: card.category,
      hp: card.hp,
      stage: card.stage,
      evolvesFrom: card.evolvesFrom,
      trainerType: card.trainerType,
      energyType: card.energyType,
      text: card.text,
      attacks: JSON.stringify(card.attacks),
    })
  );
}

interface CardRow {
  id: string;
  name: string;
  name_pt: string | null;
  local_id: string | null;
  set_id: string | null;
  set_name: string | null;
  set_code: string | null;
  category: CardCategory;
  trainer_type: string | null;
  energy_type: string | null;
  stage: string | null;
  evolves_from: string | null;
  standard: number;
  standard_inferred: number;
  expanded: number;
  rarity: string | null;
  hp: number | null;
  text: string | null;
  image_base: string | null;
  attacks: string | null;
  abilities: string | null;
}

export function openSqliteStore(file: string): CardStore {
  const db = new DatabaseSync(file, { readOnly: true });

  const cards: CardRecord[] = db
    .prepare(
      `SELECT id, name, name_pt, local_id, set_id, set_name, set_code, category, trainer_type,
              energy_type, stage, evolves_from, standard, standard_inferred, expanded,
              rarity, hp, text, image_base, attacks, abilities
         FROM cards`,
    )
    .all()
    .map((row) => {
      const r = row as unknown as CardRow;
      return {
        id: r.id,
        name: r.name,
        namePt: r.name_pt,
        category: r.category,
        stage: r.stage,
        evolvesFrom: r.evolves_from,
        trainerType: r.trainer_type,
        energyType: r.energy_type,
        regulationMark: null,
        standard: r.standard === 1,
        standardInferred: r.standard_inferred === 1,
        expanded: r.expanded === 1,
        rarity: r.rarity,
        setCode: r.set_code,
        localId: r.local_id,
        setId: r.set_id,
        setName: r.set_name,
        imageBase: r.image_base,
        hp: r.hp,
        text: r.text ?? '',
        attacks: parseAttacks(r.attacks),
        fingerprint: cardFingerprint({
          name: r.name,
          category: r.category,
          hp: r.hp,
          stage: r.stage,
          evolvesFrom: r.evolves_from,
          trainerType: r.trainer_type,
          energyType: r.energy_type,
          text: r.text,
          attacks: r.attacks,
          abilities: r.abilities,
        }),
      };
    });

  const rolesByCard = new Map<string, string[]>();
  for (const row of db.prepare('SELECT card_id, role FROM card_roles').all()) {
    const r = row as { card_id: string; role: string };
    const list = rolesByCard.get(r.card_id) ?? [];
    list.push(r.role);
    rolesByCard.set(r.card_id, list);
  }

  const bestBySource = new Map<string, PriceInfo>();
  const priceRows = db
    .prepare('SELECT card_id, source, currency, trend, low FROM card_prices')
    .all() as Array<{ card_id: string; source: string; currency: string; trend: number | null; low: number | null }>;
  for (const row of priceRows) {
    const value = row.trend ?? row.low;
    if (value === null || !Number.isFinite(value)) continue;
    const key = `${row.card_id}|${row.source}`;
    const current = bestBySource.get(key);
    // menor valor por fonte = impressão mais barata disponível
    if (!current || value < current.value) {
      bestBySource.set(key, { source: row.source, currency: row.currency, value });
    }
  }

  const pricesByCard = new Map<string, PriceInfo[]>();
  for (const [key, info] of bestBySource) {
    const cardId = key.slice(0, key.indexOf('|'));
    const list = pricesByCard.get(cardId) ?? [];
    list.push(info);
    pricesByCard.set(cardId, list);
  }

  db.close();
  return createStore(cards, rolesByCard, pricesByCard);
}
