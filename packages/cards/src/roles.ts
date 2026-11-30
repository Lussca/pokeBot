import type { CardRole, NormalizedCard } from './types.ts';

interface RoleRule {
  role: CardRole;
  test: RegExp;
  confidence: number;
  /** Restringe a regra a uma categoria de carta. */
  only?: NormalizedCard['category'];
}

/**
 * Heurísticas de papel a partir do texto da carta.
 * São aproximações: servem para contagem de engine e relatório,
 * não para simular efeitos.
 */
const RULES: RoleRule[] = [
  { role: 'draw', test: /\bdraw (\d+|a|up to \d+) cards?\b/i, confidence: 0.9, only: 'trainer' },
  { role: 'draw', test: /\bdraw (cards? )?until you have \d+ cards?\b/i, confidence: 0.85 },
  { role: 'draw', test: /\bdraw a card\b/i, confidence: 0.7 },
  { role: 'search', test: /\bsearch your deck\b/i, confidence: 0.9 },
  { role: 'gust', test: /\bswitch (in )?(1|one) of your opponent'?s benched pok[eé]mon\b/i, confidence: 0.95 },
  { role: 'gust', test: /\bswitch out your opponent'?s active pok[eé]mon\b/i, confidence: 0.9 },
  { role: 'switch', test: /\bswitch your active pok[eé]mon with (1|one) of your benched/i, confidence: 0.9, only: 'trainer' },
  { role: 'recovery', test: /\bfrom your discard pile into your hand\b/i, confidence: 0.85 },
  { role: 'recovery', test: /\bput (a|an|\d+) .*from your discard pile into your hand\b/i, confidence: 0.8 },
  { role: 'acceleration', test: /\battach (a |an |\d+ )?basic .*energy card from your (discard pile|deck)\b/i, confidence: 0.9 },
  { role: 'acceleration', test: /\battach .*energy card from your (discard pile|deck) to/i, confidence: 0.75 },
  { role: 'disruption', test: /\b(your opponent|each player) (shuffles|shuffle) (their|his or her) hand\b/i, confidence: 0.9 },
  { role: 'disruption', test: /\bdiscard .* from your opponent'?s hand\b/i, confidence: 0.85 },
  { role: 'disruption', test: /\byour opponent can'?t play (any )?(item|supporter|stadium) cards?\b/i, confidence: 0.7 },
];

export interface DetectedRole {
  role: CardRole;
  confidence: number;
}

export function detectRoles(card: NormalizedCard): DetectedRole[] {
  const found = new Map<CardRole, number>();
  const bump = (role: CardRole, confidence: number): void => {
    found.set(role, Math.max(found.get(role) ?? 0, confidence));
  };

  if (card.trainerType === 'stadium') bump('stadium', 1);
  if (card.trainerType === 'tool') bump('tool', 1);
  if (card.category === 'pokemon' && card.stage && card.stage !== 'basic') bump('enabler', 0.5);
  if (card.abilities.length > 0) bump('ability', 1);
  if (card.attacks.some((attack) => Boolean(attack.damage) || Boolean(attack.effect))) {
    bump('attacker', 1);
  }

  for (const rule of RULES) {
    if (rule.only && rule.only !== card.category) continue;
    if (rule.test.test(card.text)) bump(rule.role, rule.confidence);
  }

  return [...found.entries()]
    .map(([role, confidence]) => ({ role, confidence }))
    .sort((a, b) => a.role.localeCompare(b.role));
}
