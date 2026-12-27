import assert from 'node:assert/strict';
import test from 'node:test';
import { AiError, generatePlaybook } from './gemini.ts';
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

const ok = (text: string) => ({
  body: {
    candidates: [
      { content: { parts: [{ text: 'pensando', thought: true }, { text }] }, finishReason: 'STOP' },
    ],
    usageMetadata: { promptTokenCount: 10, totalTokenCount: 15 },
  },
});

test('envia no formato do Gemini, com a chave fora da URL, e ignora o raciocínio', async (t) => {
  const calls = mockFetch(t, [ok('{"gameplan":"Plano"}')]);
  const result = await generatePlaybook(input, { apiKey: 'segredo' });
  assert.equal(result.playbook.gameplan, 'Plano');
  assert.equal(result.usage?.total_tokens, 15);
  assert.match(calls[0]?.url ?? '', /models\/gemini-3\.8-flash:generateContent$/);
  assert.equal(calls[0]?.headers['x-goog-api-key'], 'segredo');
  assert.ok(calls[0]?.body['systemInstruction']);
  assert.equal(calls.length, 1);
});

test('limite do modelo principal: usa o reserva', async (t) => {
  t.mock.method(console, 'error', () => {});
  const calls = mockFetch(t, [{ status: 429, body: {} }, ok('{"gameplan":"ok"}')]);
  assert.equal((await generatePlaybook(input, { apiKey: 'k' })).playbook.gameplan, 'ok');
  assert.match(calls[1]?.url ?? '', /flash-lite/);
});

test('resposta cortada: tenta de novo', async (t) => {
  t.mock.method(console, 'warn', () => {});
  mockFetch(t, [ok('{"gamep'), ok('{"gameplan":"ok"}')]);
  assert.equal((await generatePlaybook(input, { apiKey: 'k' })).playbook.gameplan, 'ok');
});

test('chave inválida: erro claro, sem segunda tentativa nem detalhe da API', async (t) => {
  t.mock.method(console, 'error', () => {});
  const calls = mockFetch(t, [{ status: 400, body: { error: { details: [{ reason: 'API_KEY_INVALID' }] } } }]);
  await assert.rejects(generatePlaybook(input, { apiKey: 'x' }), (error: unknown) => {
    assert.ok(error instanceof AiError);
    assert.equal(error.message, 'Chave do Gemini inválida ou sem permissão.');
    return true;
  });
  assert.equal(calls.length, 1);
});
