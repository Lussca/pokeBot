import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeImprovement } from './deepseek.ts';
import { buildImprovementMessages } from './prompt.ts';
import type { ImprovementInput } from './types.ts';

const input: ImprovementInput = {
  cards: [
    { name: 'Dragapult ex', qty: 3, category: 'pokemon', text: 'Phantom Dive.' },
    { name: 'Carmine', qty: 4, category: 'trainer', text: 'Draw 5.' },
  ],
  summary: {
    total: 60,
    pokemon: 16,
    trainer: 32,
    energy: 12,
    basics: 6,
    pOpeningBasic: 0.54,
    pEnergyTurn2: 0.88,
    roles: { attacker: 16, draw: 4 },
    gaps: ['sem recuperação do descarte'],
    evolution: [],
  },
  meta: {
    archetype: { name: 'Dragapult ex', share: 0.35, overlap: 0.7 },
    missing: [{ name: "Lillie's Determination", avgQty: 4 }],
    extra: [{ name: 'Carmine', qty: 4 }],
    top: [{ name: 'Dragapult ex', share: 0.35 }],
  },
  pool: ['Dragapult ex', 'Carmine', "Lillie's Determination", 'Ultra Ball'],
};

test('prompt de melhoria inclui pool, meta e deck', () => {
  const messages = buildImprovementMessages(input);
  const user = messages[1]?.content ?? '';
  assert.match(user, /Dragapult ex/);
  assert.match(user, /Lillie's Determination/);
  assert.match(user, /POOL PERMITIDA/);
  assert.match(user, /Ultra Ball/);
  assert.match(messages[0]?.content ?? '', /JSON/);
});

test('valida trocas contra deck e pool e limita as cópias', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Faltam cartas de compra.',
      diagnosis: ['Pouca compra', 'Energia ok'],
      swaps: [
        { out: { name: 'Carmine', qty: 4 }, in: { name: "Lillie's Determination", qty: 4 }, why: 'compra melhor' },
        { out: { name: 'Carta Fora', qty: 1 }, in: { name: 'Ultra Ball', qty: 1 }, why: 'fora do deck' },
        { out: { name: 'Dragapult ex', qty: 5 }, in: { name: 'Carta Fora', qty: 5 }, why: 'fora da pool' },
        { out: { name: 'Dragapult ex', qty: 5 }, in: { name: 'Ultra Ball', qty: 5 }, why: 'clamp' },
      ],
      notes: ['ok'],
    },
    input,
  );

  assert.equal(plan.swaps.length, 2);
  assert.equal(plan.swaps[0]?.out.name, 'Carmine');
  assert.equal(plan.swaps[0]?.in.name, "Lillie's Determination");
  // segunda troca: só 3 Dragapult ex no deck
  assert.equal(plan.swaps[1]?.out.name, 'Dragapult ex');
  assert.equal(plan.swaps[1]?.out.qty, 3);
  assert.equal(plan.swaps[1]?.in.qty, 3);
});

test('rejeita plano sem resumo', () => {
  assert.throws(() => normalizeImprovement({ swaps: [] }, input), /resumo/);
});
