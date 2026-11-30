import assert from 'node:assert/strict';
import test from 'node:test';
import { matchArchetype, type MetaArchetypeInput } from './meta.ts';
import type { CardInfo, ResolvedEntry } from '@pokebot/rules';

function card(name: string, category: CardInfo['category'] = 'trainer'): CardInfo {
  return {
    id: name,
    name,
    category,
    stage: category === 'pokemon' ? 'basic' : null,
    isBasicEnergy: category === 'energy',
    isAceSpec: false,
    isRadiant: false,
    isPrismStar: false,
    standard: true,
    regulationMark: 'J',
  };
}

function entry(qty: number, name: string, category: CardInfo['category'] = 'trainer'): ResolvedEntry {
  return {
    qty,
    name,
    setCode: null,
    localId: null,
    section: 'unknown',
    line: '',
    card: card(name, category),
  };
}

const archetypes: MetaArchetypeInput[] = [
  {
    id: 1,
    name: 'Dragapult ex',
    share: 0.35,
    cards: [
      { name: 'Dreepy', avgQty: 4 },
      { name: 'Drakloak', avgQty: 4 },
      { name: 'Dragapult ex', avgQty: 3 },
      { name: 'Ultra Ball', avgQty: 4 },
      { name: 'Iono', avgQty: 3 },
    ],
  },
  {
    id: 2,
    name: 'Basic Box',
    share: 0.11,
    cards: [
      { name: 'Mega Kangaskhan ex', avgQty: 3 },
      { name: 'Clefairy', avgQty: 3 },
    ],
  },
];

test('escolhe o arquétipo mais próximo e calcula aderência', () => {
  const deck = [
    entry(4, 'Dreepy', 'pokemon'),
    entry(2, 'Drakloak', 'pokemon'),
    entry(3, 'Dragapult ex', 'pokemon'),
    entry(4, 'Ultra Ball'),
  ];
  const match = matchArchetype(deck, archetypes);
  assert.ok(match);
  assert.equal(match.archetype.name, 'Dragapult ex');
  assert.ok(Math.abs(match.overlap - 13 / 18) < 1e-9);
});

test('lista cartas do meta que faltam no deck', () => {
  const deck = [entry(4, 'Dreepy', 'pokemon'), entry(3, 'Dragapult ex', 'pokemon')];
  const match = matchArchetype(deck, archetypes);
  const names = match?.missing.map((item) => item.name) ?? [];
  assert.ok(names.includes('Drakloak'));
  assert.ok(names.includes('Ultra Ball'));
  assert.ok(names.includes('Iono'));
  assert.equal(names.includes('Dreepy'), false);
});

test('lista cartas do deck fora do arquétipo', () => {
  const deck = [
    entry(4, 'Dreepy', 'pokemon'),
    entry(4, 'Drakloak', 'pokemon'),
    entry(3, 'Dragapult ex', 'pokemon'),
    entry(4, 'Ultra Ball'),
    entry(3, 'Iono'),
    entry(2, 'Boss\'s Orders'),
  ];
  const match = matchArchetype(deck, archetypes);
  assert.ok(match?.extra.some((item) => item.name === "Boss's Orders"));
});

test('energia básica casa com o nome do meta', () => {
  const deck = [
    entry(4, 'Basic Fire Energy', 'energy'),
    entry(4, 'Dreepy', 'pokemon'),
    entry(4, 'Drakloak', 'pokemon'),
    entry(3, 'Dragapult ex', 'pokemon'),
    entry(4, 'Ultra Ball'),
    entry(3, 'Iono'),
  ];
  const meta: MetaArchetypeInput[] = [
    {
      id: 3,
      name: 'Com energia',
      share: 0.1,
      cards: [{ name: 'Fire Energy', avgQty: 4 }],
    },
  ];
  const match = matchArchetype(deck, meta);
  assert.equal(match?.overlap, 1);
});

test('deck vazio retorna null', () => {
  assert.equal(matchArchetype([], archetypes), null);
});
