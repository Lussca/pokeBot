import assert from 'node:assert/strict';
import test from 'node:test';
import { extractJson, normalizePlaybook } from './deepseek.ts';
import { buildMessages } from './prompt.ts';
import type { CoachInput } from './types.ts';

const input: CoachInput = {
  tone: 'tactical',
  cards: [
    { name: 'Talonflame ex', qty: 4, category: 'pokemon', text: 'Lunge Out. Frozen Wood 120.' },
    { name: 'Mega Rayquaza ex', qty: 3, category: 'pokemon', text: 'Dragon Ascent.' },
    { name: 'Ultra Ball', qty: 4, category: 'trainer', text: 'Discard 2 cards, search your deck.' },
  ],
  summary: {
    total: 11,
    pokemon: 7,
    trainer: 4,
    energy: 0,
    basics: 7,
    pOpeningBasic: 0.75,
    pEnergyTurn2: 0.6,
    roles: { attacker: 7, search: 4 },
    gaps: ['sem recuperação do descarte'],
    evolution: [{ root: 'Talonflame ex', chain: [{ name: 'Talonflame ex', qty: 4 }] }],
  },
};

test('prompt contém todas as cartas e as estatísticas', () => {
  const messages = buildMessages(input);
  assert.equal(messages[0]?.role, 'system');
  assert.match(messages[0]?.content ?? '', /JSON/);
  const user = messages[1]?.content ?? '';
  for (const card of input.cards) assert.ok(user.includes(card.name), `faltou ${card.name}`);
  assert.match(user, /75\.0%/);
  assert.match(user, /sem recuperação do descarte/);
  assert.match(user, /Tom: TÁTICO/);
});

test('tom curto muda as instruções', () => {
  const messages = buildMessages({ ...input, tone: 'short' });
  assert.match(messages[1]?.content ?? '', /Tom: CURTO/);
});

test('normaliza o playbook e descarta carta inventada', () => {
  const playbook = normalizePlaybook(
    {
      gameplan: 'Acelerar energia e atacar com Talonflame ex.',
      turns: [
        { turn: 1, goal: 'Baixar Básico e usar Ultra Ball.' },
        { turn: 'x', goal: 'inválido' },
      ],
      mulligan: 'Manter mãos com 2 Básicos.',
      searchTargets: [
        { card: 'Ultra Ball', get: ['Talonflame ex', 'Carta Inventada'] },
        { card: 'Carta Inventada', get: ['Talonflame ex'] },
      ],
      prizeMap: ['Priorizar alvos de 2 prêmios.'],
      strategy: { ahead: 'Feche com o atacante principal.', behind: 'Use Ultra Ball para achar energia.' },
      matchups: [{ archetype: 'decks rápidos', approach: 'Priorize o atacante de 1 energia.' }],
      combos: [{ name: 'Gust + ataque', steps: ['Usar Boss', 'Atacar'] }],
      commonMistakes: ['Esquecer a habilidade.'],
      keyCards: [
        { name: 'Talonflame ex', why: 'Atacante principal.' },
        { name: 'Carta Inventada', why: 'Não existe.' },
      ],
    },
    input,
  );

  assert.equal(playbook.gameplan.startsWith('Acelerar'), true);
  assert.equal(playbook.turns.length, 1);
  assert.equal(playbook.turns[0]?.turn, 1);
  assert.equal(playbook.keyCards.length, 1);
  assert.equal(playbook.keyCards[0]?.name, 'Talonflame ex');
  assert.equal(playbook.combos[0]?.steps.length, 2);
  assert.equal(playbook.searchTargets.length, 1);
  assert.deepEqual(playbook.searchTargets[0]?.get, ['Talonflame ex']);
  assert.equal(playbook.strategy.ahead.startsWith('Feche'), true);
  assert.equal(playbook.matchups[0]?.archetype, 'decks rápidos');
});

test('rejeita resposta sem gameplan', () => {
  assert.throws(() => normalizePlaybook({ turns: [] }, input), /gameplan/);
});

test('extrai JSON com cerca markdown ou texto ao redor', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Segue o JSON:\n{"a":2}\nFim.'), { a: 2 });
  assert.deepEqual(extractJson('  {"a":3}  '), { a: 3 });
});

test('extractJson falha quando não há JSON', () => {
  assert.throws(() => extractJson('texto sem json'));
});
