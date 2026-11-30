import assert from 'node:assert/strict';
import test from 'node:test';
import { applySwaps } from './swaps.ts';

const deck = [
  { name: 'Judge', qty: 1 },
  { name: 'Special Red Card', qty: 1 },
  { name: 'Fire Energy', qty: 5 },
  { name: 'Carmine', qty: 4 },
];

test('remove e adiciona mantendo o total', () => {
  const next = applySwaps(deck, [
    { out: { name: 'Fire Energy', qty: 1 }, in: { name: 'Night Stretcher', qty: 1 } },
  ]);
  assert.equal(next.find((entry) => entry.name === 'Fire Energy')?.qty, 4);
  assert.equal(next.find((entry) => entry.name === 'Night Stretcher')?.qty, 1);
  assert.equal(
    next.reduce((sum, entry) => sum + entry.qty, 0),
    deck.reduce((sum, entry) => sum + entry.qty, 0),
  );
});

test('entrada é removida quando a quantidade zera', () => {
  const next = applySwaps(deck, [
    { out: { name: 'Judge', qty: 1 }, in: { name: 'Ultra Ball', qty: 1 } },
  ]);
  assert.equal(next.some((entry) => entry.name === 'Judge'), false);
  assert.equal(next.find((entry) => entry.name === 'Ultra Ball')?.qty, 1);
});

test('soma quando a carta que entra já existe', () => {
  const next = applySwaps(deck, [
    { out: { name: 'Judge', qty: 1 }, in: { name: 'Carmine', qty: 1 } },
  ]);
  assert.equal(next.find((entry) => entry.name === 'Carmine')?.qty, 5);
});

test('ignora remoção de carta que não está no deck', () => {
  const next = applySwaps(deck, [
    { out: { name: 'Inexistente', qty: 2 }, in: { name: 'Ultra Ball', qty: 2 } },
  ]);
  assert.equal(next.find((entry) => entry.name === 'Ultra Ball')?.qty, 2);
  assert.equal(next.find((entry) => entry.name === 'Inexistente'), undefined);
});

test('aplica múltiplas trocas em sequência', () => {
  const next = applySwaps(deck, [
    { out: { name: 'Fire Energy', qty: 2 }, in: { name: 'Night Stretcher', qty: 2 } },
    { out: { name: 'Carmine', qty: 4 }, in: { name: "Lillie's Determination", qty: 4 } },
  ]);
  assert.equal(next.find((entry) => entry.name === 'Fire Energy')?.qty, 3);
  assert.equal(next.find((entry) => entry.name === 'Night Stretcher')?.qty, 2);
  assert.equal(next.find((entry) => entry.name === 'Carmine'), undefined);
  assert.equal(next.find((entry) => entry.name === "Lillie's Determination")?.qty, 4);
});
