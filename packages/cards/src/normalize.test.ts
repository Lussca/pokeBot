import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCard } from './normalize.ts';
import type { RawCard } from './types.ts';

const pokemon: RawCard = {
  id: 'sv03-125',
  localId: '125',
  name: 'Charizard ex',
  category: 'Pokemon',
  stage: 'Stage2',
  evolveFrom: 'Charmeleon',
  suffix: 'ex',
  hp: 330,
  types: ['Darkness'],
  retreat: 2,
  regulationMark: 'G',
  legal: { standard: false, expanded: true },
  set: { id: 'sv03', name: 'Obsidian Flames' },
  image: 'https://assets.tcgdex.net/en/sv/sv03/125',
  attacks: [{ name: 'Burning Darkness', cost: ['Fire'], damage: '180+', effect: '' }],
  abilities: [{ name: 'Infernal Reign', effect: 'Search your deck for up to 3 Basic Energy cards.' }],
  variants_detailed: [
    {
      type: 'holo',
      pricing: {
        cardmarket: { unit: 'EUR', low: 0.5, trend: 1.2, avg: 1.1, updated: '2026-11-29T00:00:00Z' },
        tcgplayer: {
          unit: 'USD',
          updated: '2026-11-29T00:00:00Z',
          holofoil: { productId: 1, lowPrice: 1, midPrice: 2, marketPrice: 1.75 },
        },
      },
    },
  ],
};

const trainer: RawCard = {
  id: 'sv03-166',
  name: 'Arven',
  category: 'Trainer',
  trainerType: 'Supporter',
  effect: 'Search your deck for an Item card and a Pokémon Tool card, reveal them, and put them into your hand.',
  regulationMark: 'G',
  legal: { standard: true, expanded: true },
  set: { id: 'sv03', name: 'Obsidian Flames' },
};

test('normaliza Pokémon com ataques, habilidade e marca de regulação', () => {
  const { card } = normalizeCard(pokemon);
  assert.equal(card.category, 'pokemon');
  assert.equal(card.stage, 'stage2');
  assert.equal(card.suffix, 'ex');
  assert.equal(card.hp, 330);
  assert.equal(card.regulationMark, 'G');
  assert.equal(card.standard, false);
  assert.equal(card.attacks.length, 1);
  assert.equal(card.attacks[0]?.cost?.[0], 'Fire');
  assert.match(card.text, /Infernal Reign/);
  assert.match(card.text, /Basic Energy/);
});

test('normaliza Trainer e detecta tipo', () => {
  const { card } = normalizeCard(trainer);
  assert.equal(card.category, 'trainer');
  assert.equal(card.trainerType, 'supporter');
  assert.equal(card.standard, true);
  assert.equal(card.hp, null);
});

test('extrai preços de Cardmarket e TCGplayer por variante', () => {
  const { prices } = normalizeCard(pokemon);
  const cardmarket = prices.find((price) => price.source === 'cardmarket');
  const tcgplayer = prices.find((price) => price.source === 'tcgplayer');

  assert.ok(cardmarket);
  assert.equal(cardmarket.currency, 'EUR');
  assert.equal(cardmarket.trend, 1.2);
  assert.equal(cardmarket.variant, 'holo');

  assert.ok(tcgplayer);
  assert.equal(tcgplayer.currency, 'USD');
  assert.equal(tcgplayer.trend, 1.75);
  assert.equal(tcgplayer.low, 1);
});

test('carta sem dados de preço não gera linhas', () => {
  const { prices } = normalizeCard(trainer);
  assert.equal(prices.length, 0);
});
