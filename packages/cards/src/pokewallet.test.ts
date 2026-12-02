import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PokewalletBudgetError,
  PokewalletClient,
  PokewalletRateLimitError,
  type PokewalletCard,
} from './pokewallet.ts';
import {
  normalizePokewalletCard,
  parseAttacks,
  parseReleaseDate,
  pokemonNumber,
  stripHtml,
} from './pokewallet-sync.ts';

const set = {
  setName: 'Ascended Heroes',
  setCode: 'ASC',
  setId: 'me02.5',
  releaseDate: '2026-01-30',
  standard: true,
};

function card(overrides: Partial<PokewalletCard['card_info']> = {}): PokewalletCard {
  return {
    id: 'abc123',
    card_info: {
      name: 'Vise Grip Pokémon',
      clean_name: 'Vise Grip Pokémon',
      set_name: 'Ascended Heroes',
      set_code: 'ASC',
      set_id: 'me02.5',
      card_number: '001/182',
      rarity: 'Common',
      card_type: 'Pokemon',
      hp: '60',
      stage: 'Basic',
      card_text: null,
      attacks: ['[G] Vise Grip (20)<br> Flip a coin. If heads, draw a card.'],
      retreat_cost: '1',
      product_type: 'card',
      ...overrides,
    },
  };
}

test('pokemonNumber normaliza número e promo', () => {
  assert.equal(pokemonNumber('001/182'), '1');
  assert.equal(pokemonNumber('196/198'), '196');
  assert.equal(pokemonNumber('TG24'), 'TG24');
  assert.equal(pokemonNumber(null), null);
});

test('parseReleaseDate entende o formato do PokéWallet', () => {
  assert.equal(parseReleaseDate('28th March, 2025'), '2025-03-28');
  assert.equal(parseReleaseDate(null), null);
});

test('parseAttacks extrai custo, dano e efeito', () => {
  const attacks = parseAttacks(['[G] Vise Grip (20)<br> Flip a coin.']);
  assert.equal(attacks.length, 1);
  assert.deepEqual(attacks[0]?.cost, ['Grass']);
  assert.equal(attacks[0]?.name, 'Vise Grip');
  assert.equal(attacks[0]?.damage, '20');
  assert.equal(attacks[0]?.effect, 'Flip a coin.');
  assert.equal(stripHtml('<b>Oi</b><br>tudo bem'), 'Oi tudo bem');
});

test('normaliza Pokémon do PokéWallet', () => {
  const normalized = normalizePokewalletCard(card(), set, '2026-12-02T00:00:00.000Z');
  assert.equal(normalized.id, 'pw-abc123');
  assert.equal(normalized.localId, '1');
  assert.equal(normalized.category, 'pokemon');
  assert.equal(normalized.stage, 'basic');
  assert.equal(normalized.hp, 60);
  assert.equal(normalized.setCode, 'ASC');
  assert.equal(normalized.releaseDate, '2026-01-30');
  assert.equal(normalized.standard, true);
  assert.match(normalized.text, /Vise Grip/);
});

test('normaliza treinador e energia', () => {
  const trainer = normalizePokewalletCard(
    card({ card_type: 'Trainer - Item', hp: null, stage: null, attacks: [] }),
    set,
  );
  assert.equal(trainer.category, 'trainer');
  assert.equal(trainer.trainerType, 'item');

  const energy = normalizePokewalletCard(
    card({
      name: 'Fire Energy',
      clean_name: 'Fire Energy',
      card_type: null,
      hp: null,
      stage: null,
      attacks: [],
    }),
    set,
  );
  assert.equal(energy.category, 'energy');
  assert.equal(energy.energyType, 'Normal');
});

test('cliente respeita a reserva de requisições', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ cards: [], total_cards: 0 }), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-ratelimit-remaining-hour': '9',
        'x-ratelimit-remaining-day': '9',
      },
    })) as typeof fetch;

  try {
    const client = new PokewalletClient({ apiKey: 'pk_test', reserve: 10 });
    await assert.rejects(() => client.listSetCards('ASC'), PokewalletBudgetError);
  } finally {
    globalThis.fetch = original;
  }
});

test('cliente trata 429 como limite', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'rate limit' }), {
      status: 429,
      headers: { 'retry-after': '120' },
    })) as typeof fetch;

  try {
    const client = new PokewalletClient({ apiKey: 'pk_test', reserve: 0 });
    await assert.rejects(
      () => client.listSetCards('ASC'),
      (error: unknown) =>
        error instanceof PokewalletRateLimitError && error.retryAfterSeconds === 120,
    );
  } finally {
    globalThis.fetch = original;
  }
});
