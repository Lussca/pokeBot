import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDeckList } from '@pokebot/rules';
import { createStore, type CardRecord, type PriceInfo } from './store.ts';
import { isBasicEnergyName, resolveDeckList } from './resolve.ts';

function card(overrides: Partial<CardRecord>): CardRecord {
  return {
    id: 'id',
    name: 'X',
    namePt: null,
    category: 'pokemon',
    stage: 'basic',
    evolvesFrom: null,
    trainerType: null,
    energyType: null,
    regulationMark: 'H',
    standard: true,
    standardInferred: false,
    expanded: true,
    rarity: 'Common',
    setCode: 'SVI',
    localId: '1',
    setId: 'sv01',
    setName: 'Scarlet & Violet',
    imageBase: null,
    hp: 60,
    text: '',
    attacks: [],
    ...overrides,
  };
}

const cards: CardRecord[] = [
  card({ id: 'old-zard', name: 'Charizard ex', stage: 'stage2', setCode: 'OBF', localId: '125', standard: false }),
  card({ id: 'new-zard', name: 'Charizard ex', stage: 'stage2', setCode: 'PFL', localId: '120', standard: true }),
  card({ id: 'charmander', name: 'Charmander', stage: 'basic', setCode: 'PAF', localId: '7' }),
  card({
    id: 'fire',
    name: 'Fire Energy',
    category: 'energy',
    stage: null,
    energyType: 'Normal',
    setCode: 'SVE',
    localId: '2',
  }),
  card({
    id: 'iono',
    name: 'Iono',
    category: 'trainer',
    stage: null,
    trainerType: 'supporter',
    setCode: 'PAL',
    localId: '185',
  }),
  card({
    id: 'acespec',
    name: 'Prime Catcher',
    category: 'trainer',
    stage: null,
    trainerType: 'item',
    rarity: 'ACE SPEC Rare',
    setCode: 'TEF',
    localId: '157',
  }),
  card({
    id: 'judge-old',
    name: 'Judge',
    category: 'trainer',
    stage: null,
    trainerType: 'supporter',
    setCode: 'SVI',
    localId: '176',
    standard: false,
    regulationMark: 'G',
  }),
  card({
    id: 'judge-new',
    name: 'Judge',
    category: 'trainer',
    stage: null,
    trainerType: 'supporter',
    setCode: 'POR',
    localId: '076',
    standard: true,
    regulationMark: 'J',
  }),
  card({
    id: 'stretcher',
    name: 'Night Stretcher',
    category: 'trainer',
    stage: null,
    trainerType: 'item',
    setCode: 'SFA',
    localId: '061',
  }),
  card({
    id: 'ancient',
    name: 'Ancient Trainer',
    category: 'trainer',
    stage: null,
    setCode: 'OLD',
    localId: '001',
    standard: false,
    regulationMark: 'G',
  }),
  card({
    id: 'victini-old',
    name: 'Victini',
    category: 'pokemon',
    stage: 'basic',
    hp: 70,
    text: 'V-create 100 If you have 4 or fewer Benched Pokémon, this attack does nothing.',
    setCode: 'NVI',
    localId: '15',
    standard: false,
    regulationMark: 'D',
  }),
  card({
    id: 'victini-new',
    name: 'Victini',
    category: 'pokemon',
    stage: 'basic',
    hp: 80,
    text: 'Victory Cheer Attacks used by your Evolution {R} Pokémon do 10 more damage.',
    setCode: 'SSP',
    localId: '021',
    standard: true,
  }),
  card({
    id: 'boss-old',
    name: "Boss's Orders",
    category: 'trainer',
    stage: null,
    trainerType: 'supporter',
    text: "Switch 1 of your opponent's Benched Pokémon with their Active Pokémon.",
    setCode: 'BRS',
    localId: '132',
    standard: false,
    regulationMark: 'D',
  }),
  card({
    id: 'boss-new',
    name: "Boss's Orders",
    category: 'trainer',
    stage: null,
    trainerType: 'supporter',
    text: "Switch in 1 of your opponent's Benched Pokémon to the Active Spot.",
    setCode: 'MEG',
    localId: '114',
    standard: true,
    regulationMark: 'I',
  }),
  card({
    id: 'boss-promo',
    name: "Boss's Orders",
    category: 'trainer',
    stage: null,
    trainerType: 'supporter',
    text: "Switch in 1 of your opponent's Benched Pokémon to the Active Spot.",
    setCode: null,
    localId: 'SWSH251',
    standard: false,
    regulationMark: 'F',
  }),
];

const roles = new Map<string, string[]>([
  ['iono', ['draw']],
  ['acespec', ['gust']],
  ['stretcher', ['recovery']],
]);

const prices = new Map<string, PriceInfo[]>([
  ['new-zard', [{ source: 'tcgplayer', currency: 'USD', value: 12.5 }]],
]);

const store = createStore(cards, roles, prices);

test('resolve por código do set ignorando zeros à esquerda', () => {
  const list = parseDeckList('4 Charizard ex PFL 120');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'new-zard');
});

test('resolve pelo nome preferindo impressão Standard', () => {
  const list = parseDeckList('2 Charizard ex');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'new-zard');
  assert.equal(entries[0]?.card?.isAceSpec, false);
});

test('alias de energia: "Basic Fire Energy" acha "Fire Energy"', () => {
  const list = parseDeckList('8 Basic Fire Energy');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'fire');
  assert.equal(entries[0]?.card?.isBasicEnergy, true);
});

test('sintetiza energia básica fora da base', () => {
  const list = parseDeckList('4 Basic Fairy Energy');
  const { entries } = resolveDeckList(list, store);
  assert.ok(entries[0]?.card);
  assert.equal(entries[0]?.card?.isBasicEnergy, true);
  assert.equal(entries[0]?.card?.standard, true);
});

test('expande símbolo de energia', () => {
  assert.equal(isBasicEnergyName('Basic {R} Energy'), true);
  assert.equal(isBasicEnergyName('Reversal Energy'), false);
});

test('flag ACE SPEC vem da raridade', () => {
  const list = parseDeckList('1 Prime Catcher TEF 157');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.isAceSpec, true);
});

test('carta desconhecida gera aviso e card nulo', () => {
  const list = parseDeckList('4 Carta Fantasma');
  const { entries, warnings } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card, null);
  assert.ok(warnings.some((warning) => warning.includes('Carta Fantasma')));
});

test('avisa quando o total declarado não confere', () => {
  const list = parseDeckList('4 Iono PAL 185\nTotal Cards: 60');
  const { warnings } = resolveDeckList(list, store);
  assert.ok(warnings.some((warning) => warning.includes('Total declarado')));
});

test('impressão antiga é legal se outra impressão da carta é Standard', () => {
  const list = parseDeckList('4 Judge SVI 176');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'judge-old');
  assert.equal(entries[0]?.card?.standard, true);
});

test('carta sem nenhuma impressão legal continua fora', () => {
  const list = parseDeckList('4 Ancient Trainer OLD 001');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.standard, false);
});

test('mesmo nome com efeito diferente não conta como reimpressão', () => {
  const list = parseDeckList('1 Victini NVI 15');
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'victini-old');
  assert.equal(entries[0]?.card?.standard, false);
});

test('errata de treinador conta como reimpressão', () => {
  const list = parseDeckList("1 Boss's Orders BRS 132");
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'boss-old');
  assert.equal(entries[0]?.card?.standard, true);
});

test('impressão sem setCode é resolvida pelo nome + número (promo)', () => {
  const list = {
    entries: [
      {
        qty: 1,
        name: "Boss's Orders",
        setCode: null,
        localId: 'SWSH251',
        section: 'trainer' as const,
        line: '',
      },
    ],
    declaredTotal: null,
    raw: '',
    warnings: [],
  };
  const { entries } = resolveDeckList(list, store);
  assert.equal(entries[0]?.card?.id, 'boss-promo');
});

test('examplesOfRole lista apenas cartas Standard', () => {
  assert.ok(store.examplesOfRole('recovery').includes('Night Stretcher'));
  assert.deepEqual(store.examplesOfRole('inexistente'), []);
});
