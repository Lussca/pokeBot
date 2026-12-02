'use client';

import type { AnalyzeResponse } from '@/lib/types';

interface AnalysisPanelProps {
  analysis: AnalyzeResponse | null;
  busy: boolean;
}

function pct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function decimal(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

function money(value: number, currency: string): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(value);
}

function tone(value: number): string {
  if (value >= 0.85) return 'bg-emerald-500';
  if (value >= 0.65) return 'bg-amber-500';
  return 'bg-red-500';
}

function Bar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
      <div
        className={`h-full rounded-full ${tone(value)}`}
        style={{ width: `${Math.min(100, Math.max(2, value * 100))}%` }}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-neutral-800 p-3 last:border-b-0">
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
        {title}
      </h3>
      {children}
    </div>
  );
}

export function AnalysisPanel({ analysis, busy }: AnalysisPanelProps) {
  if (!analysis) {
    return (
      <section className="flex min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6">
        <p className="text-xs text-neutral-500">{busy ? 'Analisando…' : 'Sem dados.'}</p>
      </section>
    );
  }

  const { report } = analysis;
  const { counts, legality, consistency, roles, evolution, price } = report;
  const errors = legality.issues.filter((issue) => issue.level === 'error');
  const roleEntries = Object.entries(roles.counts).sort((a, b) => b[1] - a[1]);

  return (
    <section className="flex max-h-[75vh] min-h-0 flex-col overflow-y-auto rounded-2xl border border-neutral-800 bg-neutral-900/40 lg:max-h-none">
      <div className="flex items-center justify-between border-b border-neutral-800 p-3">
        <h2 className="text-sm font-semibold text-neutral-200">Análise</h2>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            legality.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
          }`}
        >
          {legality.ok ? 'válida' : `${errors.length} erro(s)`}
        </span>
      </div>

      <Section title="Composição">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ['Pokémon', counts.pokemon],
            ['Treinador', counts.trainer],
            ['Energia', counts.energy],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg bg-neutral-950/60 py-2">
              <p className="text-lg font-semibold text-neutral-100">{value}</p>
              <p className="text-[10px] text-neutral-500">{label}</p>
            </div>
          ))}
        </div>
        {legality.issues.length > 0 && (
          <ul className="mt-2 space-y-1">
            {legality.issues.map((issue, index) => (
              <li
                key={`${issue.code}-${index}`}
                className={`text-[11px] ${issue.level === 'error' ? 'text-red-400' : 'text-amber-400'}`}
              >
                {issue.level === 'error' ? '✖' : '⚠'} {issue.message}
                {issue.cards?.length ? ` (${issue.cards.join(', ')})` : ''}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {analysis.meta && (
        <Section title="Meta (Limitless)">
          {!analysis.meta.capturedAt ? (
            <p className="text-[11px] text-neutral-500">
              Meta não baixado. Rode <code className="text-neutral-300">npm run meta</code> para
              importar os arquétipos.
            </p>
          ) : analysis.meta.match ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[11px] font-semibold text-neutral-200">
                  {analysis.meta.match.archetype.name}
                </span>
                <span className="shrink-0 text-[10px] text-neutral-500">
                  {analysis.meta.match.source === 'meta'
                    ? `${pct(analysis.meta.match.archetype.share)} do meta`
                    : 'fora do meta'}
                </span>
              </div>

              {analysis.meta.match.source === 'meta' ? (
                <>
                  <div className="mt-1">
                    <Bar value={analysis.meta.match.overlap} />
                  </div>
                  <p className="mt-1 text-[10px] text-neutral-600">
                    aderência ao arquétipo: {pct(analysis.meta.match.overlap)}
                  </p>

                  {analysis.meta.match.missing.length > 0 && (
                    <div className="mt-2">
                      <p className="text-[10px] text-neutral-500">O arquétipo usa e você não:</p>
                      <ul className="mt-0.5 space-y-0.5">
                        {analysis.meta.match.missing.map((card) => (
                          <li key={card.name} className="flex justify-between text-[11px]">
                            <span className="truncate text-neutral-400">{card.name}</span>
                            <span className="shrink-0 text-neutral-600">
                              {card.avgQty.toFixed(1)}x
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-1 text-[10px] text-neutral-500">
                  arquétipo detectado pelo próprio deck · não está no top do snapshot. A
                  otimização usa as cartas do seu deck como referência.
                </p>
              )}

              <p className="mt-2 text-[10px] text-neutral-600">
                snapshot {new Date(analysis.meta.capturedAt).toLocaleDateString('pt-BR')}
              </p>
            </>
          ) : (
            <p className="text-[11px] text-neutral-500">
              Nenhum arquétipo próximo — deck muito fora do meta atual.
            </p>
          )}
        </Section>
      )}

      <Section title="Consistência">
        <div className="space-y-2.5">
          <div>
            <div className="mb-1 flex justify-between text-[11px]">
              <span className="text-neutral-400">Mão inicial com Básico</span>
              <span className="font-semibold text-neutral-200">
                {pct(consistency.pOpeningBasic)}
              </span>
            </div>
            <Bar value={consistency.pOpeningBasic} />
            <p className="mt-1 text-[10px] text-neutral-600">
              {consistency.basics} básicos · {decimal(consistency.expectedMulligans)} mulligans
              esperados
            </p>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px]">
              <span className="text-neutral-400">Energia até o T2</span>
              <span className="font-semibold text-neutral-200">{pct(consistency.pEnergyTurn2)}</span>
            </div>
            <Bar value={consistency.pEnergyTurn2} />
            <p className="mt-1 text-[10px] text-neutral-600">{consistency.energy} energias</p>
          </div>

          {consistency.keyCards.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] text-neutral-500">Chance de comprar até o T3</p>
              {consistency.keyCards.slice(0, 4).map((card) => (
                <div key={card.name} className="flex items-center justify-between text-[11px]">
                  <span className="truncate text-neutral-400">
                    {card.name} <span className="text-neutral-600">({card.copies}x)</span>
                  </span>
                  <span className="text-neutral-300">{pct(card.pByTurn3)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      <Section title="Papéis">
        {roleEntries.length === 0 ? (
          <p className="text-[11px] text-neutral-500">Nenhum papel detectado.</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {roleEntries.map(([role, count]) => (
              <span
                key={role}
                className="rounded-full border border-neutral-700 bg-neutral-950/60 px-2 py-0.5 text-[10px] text-neutral-300"
              >
                {role} <span className="text-neutral-500">{count}</span>
              </span>
            ))}
          </div>
        )}
        {roles.gaps.length > 0 && (
          <ul className="mt-2 space-y-1">
            {roles.gaps.map((gap) => (
              <li key={gap} className="text-[11px] text-amber-400">
                ⚠ {gap}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {evolution.length > 0 && (
        <Section title="Linhas de evolução">
          <ul className="space-y-1">
            {evolution.map((line) => (
              <li key={line.root + line.chain.length} className="text-[11px] text-neutral-400">
                {line.chain
                  .map((step) => (step.qty > 0 ? `${step.name} ${step.qty}x` : step.name))
                  .join(' → ')}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Preço">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-neutral-950/60 p-2">
            <p className="text-[10px] text-neutral-500">EUR</p>
            <p className="text-sm font-semibold text-neutral-100">
              {money(price.eur.total, 'EUR')}
            </p>
          </div>
          <div className="rounded-lg bg-neutral-950/60 p-2">
            <p className="text-[10px] text-neutral-500">USD</p>
            <p className="text-sm font-semibold text-neutral-100">
              {money(price.usd.total, 'USD')}
            </p>
          </div>
        </div>
        {price.top.length > 0 && (
          <ul className="mt-2 space-y-0.5">
            {price.top.slice(0, 5).map((card) => (
              <li key={card.name} className="flex justify-between text-[11px]">
                <span className="truncate text-neutral-400">{card.name}</span>
                <span className="text-neutral-300">{money(card.unit, card.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {report.warnings.length > 0 && (
        <Section title="Avisos">
          <ul className="space-y-1">
            {report.warnings.slice(0, 8).map((warning, index) => (
              <li key={`${warning}-${index}`} className="text-[11px] text-neutral-500">
                ⚠ {warning}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </section>
  );
}
