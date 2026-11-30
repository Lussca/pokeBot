import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeImprovement } from './deepseek.ts';
import { isTeraPrinting } from './tera.ts';
import { buildImprovementMessages } from './prompt.ts';
import type { ImprovementInput } from './types.ts';

const input: ImprovementInput = {
  neededEnergyTypes: [],
  instructions: 'Não troque cartas de disruption e mantenha as energias.',
  cards: [
    {
      name: 'Dragapult ex',
      qty: 3,
      category: 'pokemon',
      text: 'Phantom Dive.',
      roles: ['attacker'],
      stage: 'stage2',
      hp: 320,
    },
    { name: 'Carmine', qty: 4, category: 'trainer', text: 'Draw 5.', roles: ['draw'] },
    { name: 'Ultra Ball', qty: 4, category: 'trainer', text: 'Search.', roles: ['search'] },
    { name: 'Judge', qty: 1, category: 'trainer', text: 'Shuffle.', roles: ['disruption'] },
    {
      name: 'Special Red Card',
      qty: 1,
      category: 'trainer',
      text: 'Discard.',
      roles: ['disruption'],
    },
    { name: 'Fire Energy', qty: 5, category: 'energy', text: '', roles: [] },
    { name: 'Lightning Energy', qty: 3, category: 'energy', text: '', roles: [] },
    {
      name: 'Legacy Energy',
      qty: 1,
      category: 'energy',
      text: 'ACE SPEC.',
      roles: [],
      isAceSpec: true,
    },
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
    { name: 'Dragapult ex', roles: ['attacker'], isAceSpec: false },
    { name: 'Carmine', roles: ['draw'], isAceSpec: false },
    { name: "Lillie's Determination", roles: ['draw'], isAceSpec: false },
    { name: 'Ultra Ball', roles: ['search'], isAceSpec: false },
    { name: 'Pokégear 3.0', roles: ['search'], isAceSpec: false },
    { name: 'Poké Pad', roles: ['search'], isAceSpec: false },
    { name: 'Night Stretcher', roles: ['recovery'], isAceSpec: false },
    { name: 'Buddy-Buddy Poffin', roles: ['search'], isAceSpec: false },
    { name: "Rosa's Encouragement", roles: ['acceleration'], isAceSpec: false },
    { name: 'Prime Catcher', roles: ['gust'], isAceSpec: true },
    { name: 'Glass Trumpet', roles: ['acceleration'], isAceSpec: false },
    { name: 'Fire Energy', roles: [], isAceSpec: false },
  ],
};

function withSmallBasic(): ImprovementInput {
  return {
    ...input,
    cards: [
      ...input.cards,
      {
        name: 'Dreepy',
        qty: 4,
        category: 'pokemon',
        text: 'Basic.',
        roles: [],
        stage: 'basic',
        hp: 70,
      },
    ],
  };
}

test('prompt inclui HP, ACE SPEC, energia exigida e as regras', () => {
  const messages = buildImprovementMessages({ ...input, neededEnergyTypes: ['Fire', 'Lightning'] });
  const user = messages[1]?.content ?? '';
  assert.match(user, /HP 320/);
  assert.match(user, /ACE SPEC/);
  assert.match(user, /Fire, Lightning/);
  const system = messages[0]?.content ?? '';
  assert.match(system, /1 ACE SPEC/);
  assert.match(system, /70 HP/);
  assert.match(system, /Rule Box/);
  assert.match(system, /PREFERÊNCIAS DO JOGADOR/);
  assert.match(user, /Não troque cartas de disruption/);
});

test('troca de energia sem tipo exigido é aceita', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Falta recuperação.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Fire Energy', qty: 1 }, in: { name: 'Night Stretcher', qty: 1 }, why: 'ok' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 1);
});

test('bloqueia remoção de energia exigida pelos ataques', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Energia.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Lightning Energy', qty: 2 },
          in: { name: 'Night Stretcher', qty: 2 },
          why: 'recuperação',
        },
      ],
      notes: [],
    },
    { ...input, neededEnergyTypes: ['Fire', 'Lightning'] },
  );
  assert.equal(plan.swaps.length, 0);
});

test('bloqueia Poké Pad num deck só de Pokémon com Rule Box', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Busca.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Fire Energy', qty: 1 }, in: { name: 'Poké Pad', qty: 1 }, why: 'busca' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 0);
});

test('aceita Poké Pad quando há Pokémon sem Rule Box', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Busca.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Fire Energy', qty: 1 }, in: { name: 'Poké Pad', qty: 1 }, why: 'busca' },
      ],
      notes: [],
    },
    withSmallBasic(),
  );
  assert.equal(plan.swaps.length, 1);
});

test('bloqueia segunda ACE SPEC', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Gust.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Judge', qty: 1 }, in: { name: 'Prime Catcher', qty: 1 }, why: 'gust' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 0);
  assert.ok(plan.notes.some((note) => note.includes('ACE SPEC')));
});

test('troca de ACE SPEC por ACE SPEC é aceita', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Trocar ACE.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Legacy Energy', qty: 1 },
          in: { name: 'Prime Catcher', qty: 1 },
          why: 'gust',
        },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 1);
});

test('bloqueia Buddy-Buddy Poffin sem Básico de até 70 HP', () => {  const plan = normalizeImprovement(
    {
      summary: 'Busca.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Fire Energy', qty: 1 },
          in: { name: 'Buddy-Buddy Poffin', qty: 1 },
          why: 'busca',
        },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 0);
});

test('aceita Buddy-Buddy Poffin quando existe Básico de até 70 HP', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Busca.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Fire Energy', qty: 1 },
          in: { name: 'Buddy-Buddy Poffin', qty: 1 },
          why: 'busca',
        },
      ],
      notes: [],
    },
    withSmallBasic(),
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
      swaps: [
        { out: { name: 'Dragapult ex', qty: 5 }, in: { name: 'Night Stretcher', qty: 5 }, why: 'x' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps[0]?.out.qty, 3);
});

test('aceita Rosa\'s Encouragement quando há Estágio 2 no deck', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Aceleração.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Fire Energy', qty: 1 },
          in: { name: "Rosa's Encouragement", qty: 1 },
          why: 'acelera',
        },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 1);
});

test('bloqueia Rosa\'s Encouragement sem Estágio 2 no deck', () => {
  const noStage2: ImprovementInput = {
    ...input,
    cards: [
      ...input.cards.filter((card) => card.name !== 'Dragapult ex'),
      {
        name: 'Mega Kangaskhan ex',
        qty: 3,
        category: 'pokemon',
        text: 'Basic.',
        roles: ['attacker'],
        stage: 'basic',
        hp: 250,
      },
    ],
  };
  const plan = normalizeImprovement(
    {
      summary: 'Aceleração.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Fire Energy', qty: 1 },
          in: { name: "Rosa's Encouragement", qty: 1 },
          why: 'acelera',
        },
      ],
      notes: [],
    },
    noStage2,
  );
  assert.equal(plan.swaps.length, 0);
});

test('bloqueia quinta cópia de uma carta', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Busca.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Fire Energy', qty: 1 }, in: { name: 'Ultra Ball', qty: 1 }, why: 'busca' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 0);
});

test('energia básica pode passar de 4 cópias', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Energia.',
      diagnosis: [],
      swaps: [
        { out: { name: 'Carmine', qty: 1 }, in: { name: 'Fire Energy', qty: 1 }, why: 'energia' },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 1);
});

test('bloqueia Glass Trumpet sem Pokémon Tera', () => {
  const plan = normalizeImprovement(
    {
      summary: 'Aceleração.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Fire Energy', qty: 1 },
          in: { name: 'Glass Trumpet', qty: 1 },
          why: 'acelera',
        },
      ],
      notes: [],
    },
    input,
  );
  assert.equal(plan.swaps.length, 0);
});

test('aceita Glass Trumpet quando há Pokémon Tera', () => {
  const withTera: ImprovementInput = {
    ...input,
    cards: input.cards.map((card) =>
      card.name === 'Dragapult ex' ? { ...card, isTera: true } : card,
    ),
  };
  const plan = normalizeImprovement(
    {
      summary: 'Aceleração.',
      diagnosis: [],
      swaps: [
        {
          out: { name: 'Fire Energy', qty: 1 },
          in: { name: 'Glass Trumpet', qty: 1 },
          why: 'acelera',
        },
      ],
      notes: [],
    },
    withTera,
  );
  assert.equal(plan.swaps.length, 1);
});

test('isTeraPrinting identifica por set e número', () => {
  assert.equal(isTeraPrinting('TWM', '130'), true);
  assert.equal(isTeraPrinting('TWM', '129'), false);
  assert.equal(isTeraPrinting('SVP', '165'), true);
  assert.equal(isTeraPrinting(null, '130'), false);
});

test('marca carta sem texto e informa o estágio do Pokémon', () => {
  const withEmpty: ImprovementInput = {
    ...input,
    cards: [
      ...input.cards,
      {
        name: 'Legendary Pyroduct',
        qty: 2,
        category: 'trainer',
        text: '',
        roles: ['stadium'],
      },
      {
        name: 'Mega Kangaskhan ex',
        qty: 4,
        category: 'pokemon',
        text: 'Run Errand.',
        roles: ['ability'],
        stage: 'basic',
        hp: 250,
      },
    ],
  };
  const messages = buildImprovementMessages(withEmpty);
  const user = messages[1]?.content ?? '';
  assert.match(user, /texto não disponível; não descreva o efeito/);
  assert.match(user, /\[pokemon · basic\]/);
  assert.match(user, /\[trainer\]/);
  assert.match(messages[0]?.content ?? '', /Básico não possui linha de evolução/);
});

test('envia o texto completo da carta (até 400 caracteres)', () => {
  const longText =
    'Choose 1: Switch your Active Pokémon with 1 of your Benched Pokémon. ' + 'x'.repeat(250);
  const withLong: ImprovementInput = {
    ...input,
    cards: [
      { name: 'Kieran', qty: 1, category: 'trainer', text: longText, roles: ['switch'] },
    ],
  };
  const user = buildImprovementMessages(withLong)[1]?.content ?? '';
  assert.ok(user.includes(longText.slice(0, 400)));
  assert.ok(user.includes('Switch your Active Pokémon'));
});

test('rejeita plano sem resumo', () => {
  assert.throws(() => normalizeImprovement({ swaps: [] }, input), /resumo/);
});
