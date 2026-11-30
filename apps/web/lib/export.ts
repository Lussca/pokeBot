import type { ResolvedCardView } from './types';

const ORDER: Array<{ category: 'pokemon' | 'trainer' | 'energy'; label: string }> = [
  { category: 'pokemon', label: 'Pokémon' },
  { category: 'trainer', label: 'Trainer' },
  { category: 'energy', label: 'Energy' },
];

export function toPtcgl(views: readonly ResolvedCardView[]): string {
  const lines: string[] = [];
  let total = 0;

  for (const section of ORDER) {
    const cards = views.filter((view) => view.category === section.category);
    if (cards.length === 0) continue;
    const count = cards.reduce((sum, card) => sum + card.qty, 0);
    total += count;
    lines.push(`${section.label}: ${count}`);
    for (const card of cards) {
      const parts = [`${card.qty} ${card.name}`];
      if (card.setCode) parts.push(card.setCode);
      if (card.localId) parts.push(card.localId);
      lines.push(parts.join(' '));
    }
    lines.push('');
  }

  lines.push(`Total Cards: ${total}`);
  return lines.join('\n');
}
