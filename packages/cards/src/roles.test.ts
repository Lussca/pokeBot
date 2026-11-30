import assert from 'node:assert/strict';
import test from 'node:test';
import { detectRoles } from './roles.ts';
import type { NormalizedCard } from './types.ts';

function card(overrides: Partial<NormalizedCard>): NormalizedCard {
  return {
    id: 'x',
    name: 'X',
    localId: null,
    setId: null,
    setName: null,
    setCode: null,
    category: 'trainer',
    trainerType: null,
    energyType: null,
    stage: null,
    evolvesFrom: null,
    suffix: null,
    hp: null,
    retreat: null,
    types: [],
    attacks: [],
    abilities: [],
    effect: null,
    rules: [],
    regulationMark: null,
    standard: true,
    expanded: true,
    rarity: null,
    imageBase: null,
    text: '',
    updatedAt: null,
    ...overrides,
  } as NormalizedCard;
}

function roles(text: string, overrides: Partial<NormalizedCard> = {}): string[] {
  return detectRoles(card({ text, ...overrides })).map((role) => role.role);
}

test('detecta draw em supporter', () => {
  assert.ok(roles('Draw 3 cards.', { trainerType: 'supporter' }).includes('draw'));
});

test('detecta busca de deck', () => {
  assert.ok(roles('Search your deck for a Pokémon.').includes('search'));
});

test('detecta gust (Boss Orders)', () => {
  const text = "Switch in 1 of your opponent's Benched Pokémon to the Active Spot.";
  assert.ok(roles(text).includes('gust'));
});

test('detecta recuperação do descarte', () => {
  assert.ok(roles('Put up to 2 Pokémon from your discard pile into your hand.').includes('recovery'));
});

test('detecta aceleração de energia', () => {
  assert.ok(
    roles('Attach a Basic Fire Energy card from your discard pile to 1 of your Benched Pokémon.').includes(
      'acceleration',
    ),
  );
});

test('stadium e tool vêm do tipo, não do texto', () => {
  assert.ok(roles('', { trainerType: 'stadium' }).includes('stadium'));
  assert.ok(roles('', { trainerType: 'tool' }).includes('tool'));
});

test('não marca gust em carta que só troca o próprio ativo', () => {
  assert.ok(!roles('Switch your Active Pokémon with 1 of your Benched Pokémon.').includes('gust'));
});

test('pokémon com ataque vira attacker', () => {
  const rolesList = detectRoles(
    card({
      category: 'pokemon',
      stage: 'basic',
      text: 'Ember 30',
      attacks: [{ name: 'Ember', cost: ['Fire'], damage: '30', effect: '' }],
    }),
  ).map((role) => role.role);
  assert.ok(rolesList.includes('attacker'));
});
