import assert from 'node:assert/strict';
import test from 'node:test';
import { AiError, generatePlaybook } from './claude.ts';
import type { CoachInput } from './types.ts';

const input: CoachInput = {
  tone: 'short',
  cards: [{ name: 'Judge', qty: 4, category: 'trainer', text: '', roles: [] }],
  summary: {
    total: 60, pokemon: 0, trainer: 4, energy: 0, basics: 0,
    pOpeningBasic: 0, pEnergyTurn2: 0, roles: {}, gaps: [], evolution: [],
  },
} as unknown as CoachInput;

function mockFetch(t: test.TestContext, replies: Array<{ status?: number; body: unknown }>) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(String(init.body)) as Record<string, unknown>,
    });
    const reply = replies.shift();
    return new Response(JSON.stringify(reply?.body), { status: reply?.status ?? 200 });
  });
  return calls;
}

test('envia no formato do Claude e ignora blocos de raciocínio', async (t) => {
  const calls = mockFetch(t, [
    {
      body: {
        content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"gameplan":"Plano"}' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    },
  ]);
  const result = await generatePlaybook(input, { apiKey: 'k' });
  assert.equal(result.playbook.gameplan, 'Plano');
  assert.equal(result.usage?.total_tokens, 15);
  assert.equal(calls[0]?.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[0]?.headers['x-api-key'], 'k');
  assert.equal(typeof calls[0]?.body['system'], 'string');
  assert.deepEqual((calls[0]?.body['messages'] as Array<{ role: string }>).map((m) => m.role), ['user']);
  assert.equal('temperature' in (calls[0]?.body ?? {}), false);
});

test('resposta cortada: tenta de novo com o dobro de tokens', async (t) => {
  const calls = mockFetch(t, [
    { body: { content: [{ type: 'text', text: '{"gamep' }], stop_reason: 'max_tokens' } },
    { body: { content: [{ type: 'text', text: '{"gameplan":"ok"}' }], stop_reason: 'end_turn' } },
  ]);
  assert.equal((await generatePlaybook(input, { apiKey: 'k' })).playbook.gameplan, 'ok');
  assert.equal(calls[1]?.body['max_tokens'], Number(calls[0]?.body['max_tokens']) * 2);
});

test('chave inválida vira erro claro, sem vazar o detalhe da API', async (t) => {
  t.mock.method(console, 'error', () => {});
  mockFetch(t, [{ status: 401, body: { error: { message: 'segredo' } } }]);
  await assert.rejects(generatePlaybook(input, { apiKey: 'x' }), (error: unknown) => {
    assert.ok(error instanceof AiError);
    assert.equal(error.message, 'Chave do Claude inválida.');
    return true;
  });
});
