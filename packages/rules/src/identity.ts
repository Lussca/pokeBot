/**
 * Identidade funcional de uma carta (para separar reimpressões de cartas
 * diferentes que só compartilham o nome, ex.: os vários Victini).
 *
 * Pokémon: mesmo HP/estágio/evolução/texto.
 * Treinador/Energia: mesmo tipo e texto equivalente — tolera errata de redação
 * ("Switch 1 ... with their Active Pokémon" vs "Switch in 1 ... to the Active Spot"),
 * mas não junta efeitos diferentes (ex.: Potion que cura 20 vs 30).
 */

export interface CardIdentityFields {
  name?: string | null;
  category?: string | null;
  hp?: number | null;
  stage?: string | null;
  evolvesFrom?: string | null;
  trainerType?: string | null;
  energyType?: string | null;
  text?: string | null;
  /** JSON bruto dos ataques (como está na base). */
  attacks?: string | null;
  /** JSON bruto das habilidades (como está na base). */
  abilities?: string | null;
}

/** minúsculas, sem acentos/pontuação, espaços normalizados. */
export function normalizeIdentity(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Texto exato de identidade (usado para igualdade direta). */
export function cardFingerprint(card: CardIdentityFields): string {
  return [
    normalizeIdentity(card.name),
    normalizeIdentity(card.category),
    normalizeIdentity(card.hp),
    normalizeIdentity(card.stage),
    normalizeIdentity(card.evolvesFrom),
    normalizeIdentity(card.trainerType),
    normalizeIdentity(card.energyType),
    normalizeIdentity(card.text),
    normalizeIdentity(card.attacks),
    normalizeIdentity(card.abilities),
  ].join('|');
}

/** Regras impressas que não fazem parte do efeito da carta. */
const BOILERPLATE = [
  /you can play only one supporter card each turn/,
  /when you play this card put it next to your active pokemon/,
  /discard it at the end of your turn/,
  /when your turn ends discard this card/,
  /discard this card at the end of your turn/,
  /you may play any number of item cards during your turn/,
];

function trainerEffect(text: string | null | undefined): string {
  let result = normalizeIdentity(text);
  for (const pattern of BOILERPLATE) result = result.replace(pattern, ' ');
  return result.replace(/\s+/g, ' ').trim();
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return b.length;
  if (!b) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let current = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const up = previous[j]!;
      const left = current[j - 1]!;
      const diagonal = previous[j - 1]!;
      current[j] = Math.min(up + 1, left + 1, diagonal + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length]!;
}

function similarity(a: string, b: string): number {
  if (!a || !b) return a === b ? 1 : 0;
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

function tokenOverlap(a: string, b: string): number {
  const left = new Set(a.split(' ').filter((word) => word.length >= 3));
  const right = new Set(b.split(' ').filter((word) => word.length >= 3));
  if (left.size === 0 && right.size === 0) return 1;
  let common = 0;
  for (const word of left) if (right.has(word)) common += 1;
  return common / new Set([...left, ...right]).size;
}

/** Cura/remoção de dano em pontos de vida (cada contador = 10). */
function healingAmount(text: string): number | null {
  const heal = text.match(/heal (\d+) damage/);
  if (heal) return Number(heal[1]);
  const remove = text.match(/remove (?:up to )?(\d+) damage counter/);
  if (remove) return Number(remove[1]) * 10;
  return null;
}

const TRAINER_MATCH_THRESHOLD = 0.65;

function trainerEffectsMatch(aText: string | null | undefined, bText: string | null | undefined): boolean {
  const a = trainerEffect(aText);
  const b = trainerEffect(bText);
  if (a === b) return true;
  // Texto ausente na base: não dá para separar com segurança.
  if (!a || !b) return true;

  const aHealing = healingAmount(a);
  const bHealing = healingAmount(b);
  if (aHealing !== null && bHealing !== null && aHealing !== bHealing) return false;

  return 0.6 * similarity(a, b) + 0.4 * tokenOverlap(a, b) >= TRAINER_MATCH_THRESHOLD;
}

/** Duas impressões são a mesma carta? */
export function sameCard(a: CardIdentityFields, b: CardIdentityFields): boolean {
  const category = normalizeIdentity(a.category);
  if (category !== normalizeIdentity(b.category)) return false;

  if (category === 'pokemon') {
    return (
      normalizeIdentity(a.hp) === normalizeIdentity(b.hp) &&
      normalizeIdentity(a.stage) === normalizeIdentity(b.stage) &&
      normalizeIdentity(a.evolvesFrom) === normalizeIdentity(b.evolvesFrom) &&
      normalizeIdentity(a.text) === normalizeIdentity(b.text)
    );
  }

  const trainerType = normalizeIdentity(a.trainerType);
  const otherTrainerType = normalizeIdentity(b.trainerType);
  if (trainerType && otherTrainerType && trainerType !== otherTrainerType) return false;

  const energyType = normalizeIdentity(a.energyType);
  const otherEnergyType = normalizeIdentity(b.energyType);
  if (energyType && otherEnergyType && energyType !== otherEnergyType) return false;

  return trainerEffectsMatch(a.text, b.text);
}

export interface IdentifiableCard extends CardIdentityFields {
  id: string;
}

/**
 * Agrupa as cartas por identidade. Retorna `id da carta -> id do grupo`
 * (o id do grupo é o menor id do conjunto).
 */
export function clusterCardIdentities(
  cards: readonly IdentifiableCard[],
): Map<string, string> {
  const byName = new Map<string, IdentifiableCard[]>();
  for (const card of cards) {
    const name = normalizeIdentity(card.name);
    const group = byName.get(name) ?? [];
    group.push(card);
    byName.set(name, group);
  }

  const result = new Map<string, string>();
  for (const group of byName.values()) {
    const clusters: IdentifiableCard[][] = [];
    for (const card of group) {
      let target = clusters.find((cluster) => sameCard(cluster[0]!, card));
      if (!target) {
        target = [];
        clusters.push(target);
      }
      target.push(card);
    }
    for (const cluster of clusters) {
      const clusterId = cluster.map((card) => card.id).sort()[0]!;
      for (const card of cluster) result.set(card.id, clusterId);
    }
  }
  return result;
}
