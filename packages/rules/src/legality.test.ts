import assert from 'node:assert/strict';
import test from 'node:test';
import { validateDeck } from './legality.ts';
import type { CardInfo, ResolvedEntry } from './types.ts';

function info(overrides: Partial<CardInfo>): CardInfo {
  return {
    id: 'id',
    name: 'X',
    category: 'pokemon',
    stage: 'basic',
    isBasicEnergy: false,
    isAceSpec: false,
    isRadiant: false,
    isPrismStar: false,
    standard: true,
    regulationMark: 'H',
    ...overrides,
  };
}

function entry(qty: number, card: CardInfo | null, name?: string): ResolvedEntry {
  return {
    qty,
    name: name ?? card?.name ?? 'Desconhecida',
    setCode: null,
    localId: null,
    section: 'unknown',
    line: '',
    card,
  };
}

const basic = (name: string) => info({ id: name, name, category: 'pokemon', stage: 'basic' });
const trainer = (name: string) => info({ id: name, name, category: 'trainer', stage: null });
const energy = (name = 'Basic Fire Energy', qtyInfo: Partial<CardInfo> = {}) =>
  info({ id: name, name, category: 'energy', stage: null, isBasicEnergy: true, ...qtyInfo });

function validDeck(): ResolvedEntry[] {
  return [
    entry(4, basic('Charmander')),
    entry(4, basic('Pidgey')),
    entry(4, basic('Rotom')),
    entry(4, trainer('Arven')),
    entry(4, trainer('Rare Candy')),
    entry(4, trainer('Iono')),
    entry(4, trainer('Boss Orders')),
    entry(4, trainer('Ultra Ball')),
    entry(4, trainer('Nest Ball')),
    entry(4, trainer('Super Rod')),
    entry(4, trainer('Switch')),
    entry(4, trainer('Professor Research')),
    entry(12, energy()),
  ];
}

test('deck válido de 60 cartas passa', () => {
  const result = validateDeck(validDeck());
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
  assert.equal(result.counts.total, 60);
  assert.equal(result.counts.pokemon, 12);
  assert.equal(result.counts.trainer, 36);
  assert.equal(result.counts.energy, 12);
});

test('reprova lista com 59 cartas', () => {
  const deck = validDeck();
  const last = deck.pop();
  deck.push({ ...last!, qty: 11 });
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'deck-size'));
});

test('reprova 5 cópias da mesma carta', () => {
  const deck = validDeck();
  deck[3] = entry(5, trainer('Arven'));
  deck[4] = entry(3, trainer('Rare Candy'));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'copy-limit'));
});

test('soma cópias de impressões diferentes pelo nome', () => {
  const deck = validDeck();
  deck[3] = entry(3, trainer('Arven'));
  deck[4] = entry(2, trainer('Arven'));
  deck[5] = entry(4, trainer('Iono'));
  deck[6] = entry(3, trainer('Boss Orders'));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'copy-limit' && issue.message.includes('Arven')));
});

test('energia básica não tem limite de cópias', () => {
  // 12 Pokémon + 7 treinadores × 4 = 28, mais 20 energias básicas = 60.
  const deck = [
    entry(4, basic('Charmander')),
    entry(4, basic('Pidgey')),
    entry(4, basic('Rotom')),
    entry(4, trainer('Arven')),
    entry(4, trainer('Rare Candy')),
    entry(4, trainer('Iono')),
    entry(4, trainer('Boss Orders')),
    entry(4, trainer('Ultra Ball')),
    entry(4, trainer('Nest Ball')),
    entry(4, trainer('Super Rod')),
    entry(20, energy()),
  ];
  const result = validateDeck(deck);
  assert.equal(result.counts.total, 60);
  assert.equal(result.ok, true, JSON.stringify(result.issues));
});

test('reprova 2 ACE SPEC', () => {
  const deck = validDeck();
  deck[3] = entry(4, info({ id: 'a', name: 'Prime Catcher', category: 'trainer', stage: null, isAceSpec: true }));
  deck[4] = entry(4, info({ id: 'b', name: 'Unfair Stamp', category: 'trainer', stage: null, isAceSpec: true }));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'acespec-limit'));
});

test('reprova 2 Radiant', () => {
  const deck = validDeck();
  deck[0] = entry(4, info({ id: 'a', name: 'Radiant Greninja', isRadiant: true }));
  deck[1] = entry(4, info({ id: 'b', name: 'Radiant Charizard', isRadiant: true }));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'radiant-limit'));
});

test('reprova lista sem Pokémon Básico', () => {
  const deck = validDeck();
  deck[0] = entry(4, info({ id: 'c', name: 'Charmeleon', stage: 'stage1' }));
  deck[1] = entry(4, info({ id: 'd', name: 'Pidgeotto', stage: 'stage1' }));
  deck[2] = entry(4, info({ id: 'e', name: 'Rotom V', stage: 'stage1' }));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'no-basic-pokemon'));
});

test('reprova carta fora do Standard', () => {
  const deck = validDeck();
  deck[3] = entry(4, info({ id: 'x', name: 'Carta Antiga', category: 'trainer', stage: null, standard: false, regulationMark: 'D' }));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'not-standard' && issue.cards?.includes('Carta Antiga')));
});

test('reprova carta não resolvida', () => {
  const deck = validDeck();
  deck[3] = entry(4, null, 'Carta Inexistente');
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'unresolved-card'));
});

test('Prism Star repete no máximo 1 por nome', () => {
  const deck = validDeck();
  deck[0] = entry(2, info({ id: 'p', name: 'Lunala ◇', isPrismStar: true }));
  deck[1] = entry(2, basic('Charmander'));
  const result = validateDeck(deck);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'prism-star-limit'));
});
