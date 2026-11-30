import assert from 'node:assert/strict';
import test from 'node:test';
import { computeStandard, isMainExpansion, type StandardInput } from './standard.ts';

function card(overrides: Partial<StandardInput>): StandardInput {
  return {
    standard: false,
    regulationMark: null,
    releaseDate: '2024-11-08',
    isBasicEnergy: false,
    setId: 'sv08',
    serieId: 'sv',
    ...overrides,
  };
}

function bulk(count: number, overrides: Partial<StandardInput>): StandardInput[] {
  return Array.from({ length: count }, () => card(overrides));
}

test('reconhece expansão principal pelo padrão do id', () => {
  assert.equal(isMainExpansion('me06', 'me'), true);
  assert.equal(isMainExpansion('sv10.5', 'sv'), true);
  assert.equal(isMainExpansion('svp', 'sv'), false);
  assert.equal(isMainExpansion('mep', 'me'), false);
  assert.equal(isMainExpansion('mfb', 'sv'), false);
  assert.equal(isMainExpansion('30th-c', 'me'), false);
  assert.equal(isMainExpansion('2024sv', 'mc'), false);
});

test('marca ativa é legal e marca antiga não é', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    ...bulk(100, { regulationMark: 'G', standard: false, setId: 'sv03', releaseDate: '2023-08-11' }),
    card({ regulationMark: 'G', setId: 'sv03', releaseDate: '2023-08-11' }),
  ];
  const result = computeStandard(cards);
  assert.deepEqual(result.activeMarks, ['H']);
  assert.equal(result.standard[200], false);
});

test('Delta Reign (sem marca) entra pela data', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    ...bulk(141, {
      regulationMark: null,
      standard: false,
      setId: 'me06',
      serieId: 'me',
      releaseDate: '2026-11-06',
    }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.cutoff, '2024-11-08');
  assert.equal(result.standard[100], true);
  assert.equal(result.inferred, 141);
});

test('coleção e promoção sem marca ficam de fora', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    ...bulk(30, {
      standard: false,
      setId: '30th-c',
      serieId: 'me',
      releaseDate: '2026-09-16',
    }),
    ...bulk(15, {
      standard: false,
      setId: '2024sv',
      serieId: 'mc',
      releaseDate: '2024-12-04',
    }),
    ...bulk(34, {
      standard: false,
      setId: 'mfb',
      serieId: 'sv',
      releaseDate: '2023-09-29',
    }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.standard[100], false);
  assert.equal(result.standard[130], false);
  assert.equal(result.standard[145], false);
});

test('expansão principal antiga sem marca continua fora', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    ...bulk(30, { setId: 'sv02', serieId: 'sv', releaseDate: '2023-06-09' }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.standard[100], false);
});

test('set majoritariamente legal corrige marca isolada errada (Judge DRI)', () => {
  const cards = [
    ...bulk(236, { regulationMark: 'I', standard: true, setId: 'sv10' }),
    ...bulk(6, { regulationMark: 'H', standard: true, setId: 'sv10' }),
    ...bulk(2, { regulationMark: 'G', standard: false, setId: 'sv10' }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.standard[242], true);
  assert.equal(result.standard[243], true);
});

test('set majoritariamente fora do formato não é promovido', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'I', standard: true, setId: 'sv10' }),
    ...bulk(100, { regulationMark: 'G', standard: false, setId: 'sv01', releaseDate: '2023-03-31' }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.standard[150], false);
});

test('energia básica é sempre legal, mesmo antiga', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    card({
      regulationMark: null,
      standard: false,
      isBasicEnergy: true,
      setId: 'sve',
      serieId: 'sv',
      releaseDate: '2023-03-31',
    }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.standard[100], true);
});

test('marca mais nova que a ativa entra pela data', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    ...bulk(40, {
      regulationMark: 'K',
      standard: false,
      setId: 'me07',
      serieId: 'me',
      releaseDate: '2027-02-01',
    }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.standard[100], true);
  assert.equal(result.maxActiveMark, 'H');
});

test('set promocional misto não puxa a data de rotação para trás', () => {
  const cards = [
    ...bulk(100, { regulationMark: 'H', standard: true, setId: 'sv08' }),
    ...bulk(54, {
      regulationMark: 'G',
      standard: false,
      setId: 'svp',
      serieId: 'sv',
      releaseDate: '2023-03-31',
    }),
    ...bulk(46, {
      regulationMark: 'H',
      standard: true,
      setId: 'svp',
      serieId: 'sv',
      releaseDate: '2023-03-31',
    }),
  ];
  const result = computeStandard(cards);
  assert.equal(result.cutoff, '2024-11-08');
});
