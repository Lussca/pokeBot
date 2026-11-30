export interface RequirementCard {
  name: string;
  qty: number;
  category: 'pokemon' | 'trainer' | 'energy';
  stage?: string | null;
  hp?: number | null;
  isAceSpec?: boolean;
  isRadiant?: boolean;
  isPrismStar?: boolean;
  isTera?: boolean;
}

function key(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const isBasic = (card: RequirementCard): boolean =>
  card.category === 'pokemon' && card.stage === 'basic';

/** Pokémon com Rule Box: ex, V, VMAX, VSTAR, V-UNION, Radiant, Prism Star. */
export function hasRuleBox(card: RequirementCard): boolean {
  if (card.isRadiant || card.isPrismStar) return true;
  return /\s(ex|V|VMAX|VSTAR|V-UNION)$/.test(card.name) || card.name.includes('◇');
}

/**
 * Pré-requisitos de cartas de busca/evolução.
 * Ex.: Buddy-Buddy Poffin só busca Básico com até 70 HP — num deck só de
 * básicos grandes a carta é inútil.
 */
const RULES: Record<string, (deck: RequirementCard[]) => boolean> = {
  'buddy-buddy poffin': (deck) =>
    deck.some((card) => isBasic(card) && (card.hp ?? Number.POSITIVE_INFINITY) <= 70),
  'poke pad': (deck) =>
    deck.some((card) => card.category === 'pokemon' && !hasRuleBox(card)),
  'nest ball': (deck) => deck.some(isBasic),
  'ultra ball': (deck) => deck.some((card) => card.category === 'pokemon'),
  'poke ball': (deck) => deck.some((card) => card.category === 'pokemon'),
  'great ball': (deck) => deck.some((card) => card.category === 'pokemon'),
  'level ball': (deck) =>
    deck.some((card) => card.category === 'pokemon' && (card.hp ?? Number.POSITIVE_INFINITY) <= 90),
  'rare candy': (deck) =>
    deck.some((card) => card.stage === 'stage2') && deck.some(isBasic),
  "rosa's encouragement": (deck) => deck.some((card) => card.stage === 'stage2'),
  'glass trumpet': (deck) => deck.some((card) => card.isTera === true),
  'energy search': (deck) => deck.some((card) => card.category === 'energy'),
  'earthen vessel': (deck) => deck.some((card) => card.category === 'energy'),
};

export function cardRequirementMet(name: string, deck: readonly RequirementCard[]): boolean {
  const rule = RULES[key(name)];
  return rule ? rule([...deck]) : true;
}

/** Soma de cópias de ACE SPEC (o limite oficial é 1 por deck). */
export function aceSpecTotal(deck: readonly RequirementCard[]): number {
  return deck
    .filter((card) => card.isAceSpec)
    .reduce((sum, card) => sum + card.qty, 0);
}
