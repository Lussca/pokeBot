import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { matchArchetype } from '@pokebot/analysis';
import {
  DeepSeekError,
  generateImprovement,
  getCached,
  isTeraPrinting,
  setCached,
} from '@pokebot/ai';
import type { ImprovementInput, ImprovementPlan } from '@pokebot/ai';
import { analyzeDeck, getStore } from '@/lib/deck';
import { loadMeta } from '@/lib/meta';
import type { DeckEntryInput } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  let body: { text?: string; entries?: DeckEntryInput[]; refresh?: boolean; instructions?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'bad_request', message: 'JSON inválido.' }, { status: 400 });
  }

  const { entries, report } = analyzeDeck(body);

  if (report.counts.total !== 60) {
    return NextResponse.json(
      {
        error: 'incomplete_deck',
        message: `O deck tem ${report.counts.total} cartas. Complete as 60 para otimizar.`,
      },
      { status: 422 },
    );
  }

  const snapshot = loadMeta();
  if (snapshot.archetypes.length === 0) {
    return NextResponse.json(
      {
        error: 'meta_missing',
        message: 'Meta não baixado. Rode `npm run meta` e tente de novo.',
      },
      { status: 409 },
    );
  }

  const match = matchArchetype(entries, snapshot.archetypes);
  const cardStore = getStore();
  const instructions =
    typeof body.instructions === 'string' ? body.instructions.trim().slice(0, 600) : '';

  const neededEnergyTypes = new Set<string>();
  for (const entry of entries) {
    const record = entry.card ? cardStore.byId(entry.card.id) : undefined;
    for (const attack of record?.attacks ?? []) {
      for (const type of attack.cost ?? []) {
        if (type && type !== 'Colorless') neededEnergyTypes.add(type);
      }
    }
  }

  const deckNames = entries.map((entry) => entry.card?.name ?? entry.name);
  // Pool = cartas do arquétipo de referência + as do deck. Evita "techs" aleatórias
  // vindas de outros arquétipos (ex.: Rosa's Encouragement num deck que não a usa).
  const matchedArchetype = match
    ? snapshot.archetypes.find((archetype) => archetype.id === match.archetype.id)
    : undefined;
  const baseArchetypes = matchedArchetype ? [matchedArchetype] : snapshot.archetypes.slice(0, 3);
  const metaNames = baseArchetypes.flatMap((archetype) =>
    archetype.cards.map((card) => card.name),
  );
  const poolNames = [...new Set([...metaNames, ...deckNames])].slice(0, 600);
  const pool = poolNames.map((name) => {
    const records = cardStore.byName(name);
    const record = records.find((candidate) => candidate.standard) ?? records[0];
    return {
      name,
      roles: record ? cardStore.rolesOf(record.id) : [],
      isAceSpec: record ? cardStore.flagsOf(record).isAceSpec : false,
      isTera: record ? isTeraPrinting(record.setCode, record.localId) : false,
    };
  });

  const input: ImprovementInput = {
    cards: entries.map((entry) => {
      const record = entry.card ? cardStore.byId(entry.card.id) : undefined;
      return {
        name: entry.card?.name ?? entry.name,
        qty: entry.qty,
        category: entry.card?.category ?? 'trainer',
        text: record?.text ?? '',
        roles: entry.card ? cardStore.rolesOf(entry.card.id) : [],
        hp: record?.hp ?? null,
        stage: entry.card?.stage ?? null,
        isAceSpec: entry.card?.isAceSpec ?? false,
        isRadiant: entry.card?.isRadiant ?? false,
        isPrismStar: entry.card?.isPrismStar ?? false,
        isTera: record ? isTeraPrinting(record.setCode, record.localId) : false,
      };
    }),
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
    meta: match
      ? {
          archetype: {
            name: match.archetype.name,
            share: match.archetype.share,
            overlap: match.overlap,
          },
          missing: match.missing,
          extra: match.extra,
          top: snapshot.archetypes
            .slice(0, 5)
            .map((archetype) => ({ name: archetype.name, share: archetype.share })),
        }
      : null,
    pool,
    neededEnergyTypes: [...neededEnergyTypes],
    instructions,
  };

  const hash = createHash('sha256')
    .update('improve|')
    .update(snapshot.capturedAt ?? '')
    .update('|')
    .update(String(match?.archetype.id ?? 'none'))
    .update('|')
    .update(instructions)
    .update('|')
    .update(input.cards.map((card) => `${card.qty}x ${card.name}`).sort().join('|'))
    .digest('hex')
    .slice(0, 20);

  const enrichPlan = (plan: ImprovementPlan): ImprovementPlan => ({
    ...plan,
    swaps: plan.swaps.map((swap) => {
      const records = cardStore.byName(swap.in.name);
      const record = records.find((candidate) => candidate.standard) ?? records[0];
      return {
        ...swap,
        inText: record?.text ?? '',
        inRoles: record ? cardStore.rolesOf(record.id) : [],
      };
    }),
  });

  const cached = body.refresh ? null : getCached<ImprovementPlan>(hash);  if (cached) {
    return NextResponse.json({
      plan: enrichPlan(cached),
      cached: true,
      archetype: match?.archetype ?? null,
      overlap: match?.overlap ?? 0,
    });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: 'missing_key',
        message:
          'Chave da DeepSeek não configurada. Crie apps/web/.env.local com DEEPSEEK_API_KEY=... e reinicie o servidor.',
      },
      { status: 503 },
    );
  }

  try {
    const { plan, usage } = await generateImprovement(input, { apiKey });
    setCached(hash, plan);
    return NextResponse.json({
      plan: enrichPlan(plan),
      cached: false,
      usage,
      archetype: match?.archetype ?? null,
      overlap: match?.overlap ?? 0,
    });
  } catch (error) {
    if (error instanceof DeepSeekError) {
      return NextResponse.json(
        { error: 'ai_error', message: error.message },
        { status: error.status },
      );
    }
    console.error('Falha inesperada ao otimizar o deck', error);
    return NextResponse.json(
      { error: 'ai_error', message: 'Falha inesperada ao gerar os ajustes.' },
      { status: 500 },
    );
  }
}
