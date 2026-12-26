import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { AiError, generatePlaybook, getCached, setCached } from '@pokebot/ai';
import type { CoachInput, PlaybookTone } from '@pokebot/ai';
import { blockIfLocked } from '@/lib/ai-access';
import { analyzeDeck, getStore } from '@/lib/deck';
import type { DeckEntryInput } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: Request): Promise<NextResponse> {
  const blocked = await blockIfLocked();
  if (blocked) return blocked;

  let body: { text?: string; entries?: DeckEntryInput[]; tone?: string; refresh?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'bad_request', message: 'JSON inválido.' }, { status: 400 });
  }

  const { entries, report } = analyzeDeck(body);

  if (report.counts.total === 0) {
    return NextResponse.json(
      { error: 'empty_deck', message: 'Monte o deck antes de gerar o playbook.' },
      { status: 400 },
    );
  }

  if (report.counts.total !== 60) {
    return NextResponse.json(
      {
        error: 'incomplete_deck',
        message: `O deck tem ${report.counts.total} cartas. Complete as 60 para um playbook confiável.`,
      },
      { status: 422 },
    );
  }

  const cardStore = getStore();
  const cards: CoachInput['cards'] = entries.map((entry) => ({
    name: entry.card?.name ?? entry.name,
    qty: entry.qty,
    category: entry.card?.category ?? 'trainer',
    text: entry.card ? (cardStore.byId(entry.card.id)?.text ?? '') : '',
    roles: entry.card ? cardStore.rolesOf(entry.card.id) : [],
  }));

  const tone: PlaybookTone = body.tone === 'short' ? 'short' : 'tactical';

  const input: CoachInput = {
    cards,
    tone,
    summary: {
      total: report.counts.total,
      pokemon: report.counts.pokemon,
      trainer: report.counts.trainer,
      energy: report.counts.energy,
      basics: report.consistency.basics,
      pOpeningBasic: report.consistency.pOpeningBasic,
      pEnergyTurn2: report.consistency.pEnergyTurn2,
      roles: report.roles.counts,
      gaps: report.roles.gaps,
      evolution: report.evolution,
    },
  };

  const hash = createHash('sha256')
    .update(tone)
    .update('|')
    .update(cards.map((card) => `${card.qty}x ${card.name}`).sort().join('|'))
    .digest('hex')
    .slice(0, 20);

  const cached = body.refresh ? null : getCached(hash);
  if (cached) {
    return NextResponse.json({ playbook: cached, cached: true });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: 'missing_key',
        message:
          'Chave do Claude não configurada. Defina ANTHROPIC_API_KEY no servidor.',
      },
      { status: 503 },
    );
  }

  try {
    const { playbook, usage } = await generatePlaybook(input, { apiKey });
    setCached(hash, playbook);
    return NextResponse.json({ playbook, cached: false, usage });
  } catch (error) {
    if (error instanceof AiError) {
      return NextResponse.json(
        { error: 'ai_error', message: error.message },
        { status: error.status },
      );
    }
    console.error('Falha inesperada no copiloto', error);
    return NextResponse.json(
      { error: 'ai_error', message: 'Falha inesperada ao gerar o playbook.' },
      { status: 500 },
    );
  }
}
