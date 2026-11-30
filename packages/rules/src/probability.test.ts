import assert from 'node:assert/strict';
import test from 'node:test';
import {
  combination,
  expectedMulligans,
  hypergeometricAtLeast,
  probDrawByTurn,
  probOpeningWithBasic,
} from './probability.ts';

test('combinações', () => {
  assert.equal(combination(10, 3), 120);
  assert.equal(combination(5, 0), 1);
  assert.equal(combination(5, 6), 0);
  assert.ok(Math.abs(combination(60, 7) - 386206920) < 1e-6);
});

test('hipergeométrica: pelo menos 1 em 2 compras de 10 com 3 alvos', () => {
  const p = hypergeometricAtLeast(1, 10, 3, 2);
  assert.ok(Math.abs(p - 1 + 21 / 45) < 1e-9);
});

test('4 cópias de uma carta em 7 de 60', () => {
  const p = hypergeometricAtLeast(1, 60, 4, 7);
  assert.ok(Math.abs(p - 0.3995) < 0.001, `obtido ${p}`);
});

test('12 básicos em 60 abrem a mão ~81% das vezes', () => {
  const p = probOpeningWithBasic(60, 12);
  assert.ok(Math.abs(p - 0.8094) < 0.001, `obtido ${p}`);
});

test('sem Básicos a mão nunca abre válida', () => {
  assert.equal(probOpeningWithBasic(60, 0), 0);
  assert.equal(expectedMulligans(0), Number.POSITIVE_INFINITY);
  assert.equal(expectedMulligans(1), 0);
});

test('mulligans esperados', () => {
  assert.ok(Math.abs(expectedMulligans(0.8) - 0.25) < 1e-9);
  assert.ok(Math.abs(expectedMulligans(0.5) - 1) < 1e-9);
});

test('probabilidade aumenta com o número de turnos', () => {
  const t1 = probDrawByTurn(4, 60, 1);
  const t3 = probDrawByTurn(4, 60, 3);
  assert.ok(t3 > t1);
  assert.ok(t3 <= 1);
});

test('hipergeométrica bate com simulação de Monte Carlo', () => {
  let seed = 12345;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const shuffleDraw = (): boolean => {
    const deck = Array.from({ length: 60 }, (_, i) => i < 12);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [deck[i], deck[j]] = [deck[j]!, deck[i]!];
    }
    return deck.slice(0, 7).some(Boolean);
  };

  const trials = 20000;
  let hits = 0;
  for (let i = 0; i < trials; i++) if (shuffleDraw()) hits++;
  const simulated = hits / trials;
  const exact = probOpeningWithBasic(60, 12);
  assert.ok(Math.abs(simulated - exact) < 0.015, `simulado ${simulated} vs exato ${exact}`);
});
