import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeImprovement } from './deepseek.ts';
import { buildImprovementMessages } from './prompt.ts';
import type { ImprovementInput } from './types.ts';

const input: ImprovementInput = {
  cards: [
    { name: 'Dragapult ex', qty: 3, category: 'pokemon', text: 'Phantom Dive.', roles: ['attacker'] },
    { name: 'Carmine', qty: 4, category: 'trainer', text: 'Draw 5.', roles: ['draw'] },
    { name: 'Judge', qty: 1, category: 'trainer', text: 'Each player shuffles.', roles: ['disruption'] },
    {
      name: 'Special Red Card',
      qty: 1,
      category: 'trainer',
      text: 'Discard.',
      roles: ['disruption'],
    },
    { name: 'Fire Energy', qty: 5, category: 'energy', text: '', roles: [] },
  ],
  summary: {
    total: 60,
    pokemon: 16,
    trainer: 32,
    energy: 12,
    basics: 6,
    pOpeningBasic: 0.54,
    pEnergyTurn2: 0.88,
    roles: { attacker: 3, draw: 4, disruption: 2 },
    gaps: ['sem recuperação do descarte'],
    evolution: [],
  },
  meta: {
    archetype: { name: 'Mega Rayquaza ex', share: 0.026, overlap: 0.9 },
    missing: [{ name: 'Night Stretcher', avgQty: 2 }],
    extra: [{ name: 'Judge', qty: 1 }],
    top: [{ name: 'Dragapult ex', share: 0.35 }],
  },
  pool: [
    { name: 'Dragapult ex', roles: ['attacker'] },
    { name: 'Carmine', roles: ['draw'] },
    { name: "Lillie's Determination", roles: ['draw'] },
    { name: 'Ultra Ball', roles: ['search'] },
    { name: 'Pokégear 3.0', roles: ['search'] },
    { name: 'Night Stretcher', roles: ['recovery'] },
    { name: 'Fire Energy', roles: [] },
  ],
};

test('prompt de melhoria inclui papéis, pool e meta', () => {
  const messages = buildImprovementMessages(input);
  const user = messages[1]?.content ?? '';
  assert.match(user, /Dragapult ex/);
  assert.match(user, /disruption/);
  assert.match(user, /Night Stretcher/);
  assert.match(user, /POOL PERMITIDA/);
  assert.match(messages[0]?.content ?? '', /menos de 2 cópias/);
});

test('troca de energia por recuperação é aceita', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Falta recuperação.',
      diagnosis: [],
      swaps: [{ out: { name: 'Fire Energy', qty: 1 }, in: { name: 'Night Stretcher', qty: 1 }, why: 'ok' }],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 1);
  assert.equal(plan.swaps[0]?.in.name, 'Night Stretcher');
});

test('troca de compra por compra é aceita', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Melhorar compra.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Carmine', qty: 4 }, in: { name: "Lillie's Determination", qty: 4 }, why: 'ok' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 1);
});

test('bloqueia troca que derruba disruption para menos de 2', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Trocar disruption.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Judge', qty: 1 }, in: { name: 'Pokégear 3.0', qty: 1 }, why: 'busca' },
        {
          out: { name: 'Special Red Card', qty: 1 },
          in: { name: 'Ultra Ball', qty: 1 },
          why: 'busca',
        },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 0);
  assert.ok(plan.notes.some((note) => note.includes('descartada')));
});

test('limita a quantidade ao número de cópias no deck', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Clamp.',
      diagnosis: [],
      swaps: [{ out: { name: 'Dragapult ex', qty: 5 }, in: { name: 'Ultra Ball', qty: 5 }, why: 'x' }],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps[0]?.out.qty, 3);
});

test('rejeita plano sem resumo', () => {
  assert.throws(() => normalizeImprovement({ swaps: [] }, input), /resumo/);
});
