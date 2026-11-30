import type {
  CardCategory,
  NormalizedCard,
  PriceRow,
  RawCard,
  RawTcgplayerPrice,
} from './types.ts';

const CATEGORY: Record<string, CardCategory> = {
  Pokemon: 'pokemon',
  Trainer: 'trainer',
  Energy: 'energy',
};

const STAGE: Record<string, string> = {
  Basic: 'basic',
  Stage1: 'stage1',
  Stage2: 'stage2',
};

const TCG_VARIANT: Record<string, string> = {
  normal: 'normal',
  reverse: 'reverse-holofoil',
  holo: 'holofoil',
  firstEdition: '1stEditionHolofoil',
  wPromo: 'holofoil',
};

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function cleanString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** Marcas vêm como "H", "j" ou o literal "None" — normaliza para maiúscula ou nulo. */
function normalizeMark(value: unknown): string | null {
  const mark = cleanString(value);
  if (!mark || /^none$/i.test(mark)) return null;
  return mark.toUpperCase();
}

function isPriceObject(value: unknown): value is RawTcgplayerPrice {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickTcgPrice(
  tcg: Record<string, unknown>,
  variant: string | undefined,
): RawTcgplayerPrice | null {
  const preferred = variant ? TCG_VARIANT[variant] ?? variant : undefined;
  if (preferred && isPriceObject(tcg[preferred])) return tcg[preferred] as RawTcgplayerPrice;
  for (const key of ['normal', 'holofoil', 'reverse-holofoil', '1stEditionHolofoil']) {
    if (isPriceObject(tcg[key])) return tcg[key] as RawTcgplayerPrice;
  }
  for (const [key, value] of Object.entries(tcg)) {
    if (key !== 'unit' && key !== 'updated' && isPriceObject(value) && 'productId' in value) {
      return value;
    }
  }
  return null;
}

/** Converte o payload cru da TCGdex no modelo interno + linhas de preço. */
export function normalizeCard(raw: RawCard): { card: NormalizedCard; prices: PriceRow[] } {
  const attacks = (raw.attacks ?? []).map((attack) => ({
    name: attack.name,
    cost: attack.cost ?? [],
    damage: attack.damage ?? '',
    effect: attack.effect ?? '',
  }));
  const abilities = (raw.abilities ?? []).map((ability) => ({
    name: ability.name,
    effect: ability.effect ?? '',
    type: ability.type,
  }));
  const rules = Array.isArray(raw.rules) ? raw.rules.filter((rule) => typeof rule === 'string') : [];

  const text = [
    raw.effect ?? '',
    ...abilities.map((ability) => `${ability.name} ${ability.effect}`),
    ...attacks.map((attack) => `${attack.name} ${attack.damage} ${attack.effect}`),
    ...rules,
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  const categoryKey = raw.category ?? '';
  const card: NormalizedCard = {
    id: raw.id,
    name: raw.name,
    namePt: null,
    localId: cleanString(raw.localId),
    setId: cleanString(raw.set?.id),
    setName: cleanString(raw.set?.name),
    setCode: null,
    serieId: null,
    category: CATEGORY[categoryKey] ?? 'trainer',    trainerType: raw.trainerType ? raw.trainerType.toLowerCase() : null,
    energyType: cleanString(raw.energyType),
    stage: raw.stage ? STAGE[raw.stage] ?? raw.stage.toLowerCase() : null,
    evolvesFrom: cleanString(raw.evolveFrom),
    suffix: cleanString(raw.suffix),
    hp: toNumber(raw.hp),
    retreat: toNumber(raw.retreat),
    types: raw.types ?? [],
    attacks,
    abilities,
    effect: cleanString(raw.effect),
    rules,
    regulationMark: normalizeMark(raw.regulationMark),
    standard: Boolean(raw.legal?.standard),
    standardInferred: false,
    expanded: Boolean(raw.legal?.expanded),
    rarity: cleanString(raw.rarity),
    imageBase: cleanString(raw.image),
    releaseDate: null,
    text,
    updatedAt: cleanString(raw.updated),
  };

  const prices: PriceRow[] = [];
  const seen = new Set<string>();

  for (const variant of raw.variants_detailed ?? []) {
    const variantType = variant.type ?? 'default';
    const cardmarket = variant.pricing?.cardmarket;
    if (cardmarket) {
      const key = `cardmarket:${variantType}`;
      if (!seen.has(key)) {
        seen.add(key);
        prices.push({
          cardId: raw.id,
          source: 'cardmarket',
          variant: variantType,
          currency: cardmarket.unit ?? 'EUR',
          low: toNumber(cardmarket.low),
          trend: toNumber(cardmarket.trend),
          avg: toNumber(cardmarket.avg),
          updatedAt: cleanString(cardmarket.updated),
        });
      }
    }

    const tcg = variant.pricing?.tcgplayer;
    if (tcg) {
      const price = pickTcgPrice(tcg, variant.type);
      const key = `tcgplayer:${variantType}`;
      if (price && !seen.has(key)) {
        seen.add(key);
        prices.push({
          cardId: raw.id,
          source: 'tcgplayer',
          variant: variantType,
          currency: 'USD',
          low: toNumber(price.lowPrice),
          trend: toNumber(price.marketPrice),
          avg: toNumber(price.midPrice),
          updatedAt: cleanString(tcg.updated),
        });
      }
    }
  }

  return { card, prices };
}
