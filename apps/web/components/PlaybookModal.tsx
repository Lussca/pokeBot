'use client';

import { useEffect, useRef, useState } from 'react';
import { coachApi, CoachError } from '@/lib/client';
import type { DeckEntryInput, Playbook, PlaybookTone } from '@/lib/types';

interface PlaybookModalProps {
  open: boolean;
  entries: DeckEntryInput[];
  onClose: () => void;
}

function toText(playbook: Playbook): string {
  const lines: string[] = ['COMO JOGAR', playbook.gameplan, ''];

  if (playbook.turns.length > 0) {
    lines.push('TURNOS');
    for (const step of playbook.turns) lines.push(`T${step.turn}: ${step.goal}`);
    lines.push('');
  }
  if (playbook.mulligan) lines.push('MULLIGAN', playbook.mulligan, '');
  if (playbook.searchTargets.length > 0) {
    lines.push('O QUE BUSCAR');
    for (const target of playbook.searchTargets) {
      lines.push(`- ${target.card}: ${target.get.join(', ')}`);
    }
    lines.push('');
  }
  if (playbook.prizeMap.length > 0) {
    lines.push('MAPA DE PRÊMIOS');
    for (const item of playbook.prizeMap) lines.push(`- ${item}`);
    lines.push('');
  }
  if (playbook.strategy.ahead || playbook.strategy.behind) {
    lines.push('PLANO A / PLANO B');
    if (playbook.strategy.ahead) lines.push(`Na frente: ${playbook.strategy.ahead}`);
    if (playbook.strategy.behind) lines.push(`Atrás: ${playbook.strategy.behind}`);
    lines.push('');
  }
  if (playbook.matchups.length > 0) {
    lines.push('MATCHUPS');
    for (const matchup of playbook.matchups) {
      lines.push(`- ${matchup.archetype}: ${matchup.approach}`);
    }
    lines.push('');
  }
  if (playbook.combos.length > 0) {
    lines.push('COMBOS');
    for (const combo of playbook.combos) {
      lines.push(combo.name);
      combo.steps.forEach((step, index) => lines.push(`  ${index + 1}. ${step}`));
    }
    lines.push('');
  }
  if (playbook.keyCards.length > 0) {
    lines.push('CARTAS-CHAVE');
    for (const card of playbook.keyCards) lines.push(`- ${card.name}: ${card.why}`);
    lines.push('');
  }
  if (playbook.commonMistakes.length > 0) {
    lines.push('ERROS COMUNS');
    for (const mistake of playbook.commonMistakes) lines.push(`- ${mistake}`);
  }

  return lines.join('\n');
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-neutral-800 px-4 py-3 last:border-b-0">
      <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function PlaybookModal({ open, entries, onClose }: PlaybookModalProps) {
  const [request, setRequest] = useState<{ tone: PlaybookTone; id: number }>({
    tone: 'tactical',
    id: 0,
  });
  const refreshRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [playbook, setPlaybook] = useState<Playbook | null>(null);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const refresh = refreshRef.current;
    refreshRef.current = false;

    setLoading(true);
    setError(null);
    setPlaybook(null);
    setUsage(null);
    setCopied(false);

    coachApi(entries, { tone: request.tone, refresh }, controller.signal)
      .then((result) => {
        setPlaybook(result.playbook);
        setCached(result.cached);
        setUsage(result.usage?.total_tokens ?? null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        const code = caught instanceof CoachError ? caught.code : 'unknown';
        const message =
          caught instanceof Error ? caught.message : 'Não foi possível gerar o playbook.';
        setError({ code, message });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, entries, request]);

  if (!open) return null;

  function changeTone(tone: PlaybookTone): void {
    if (tone === request.tone) return;
    refreshRef.current = false;
    setRequest((current) => ({ tone, id: current.id + 1 }));
  }

  function regenerate(): void {
    refreshRef.current = true;
    setRequest((current) => ({ ...current, id: current.id + 1 }));
  }

  async function copy(): Promise<void> {
    if (!playbook) return;
    try {
      await navigator.clipboard.writeText(toText(playbook));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard bloqueado: ignora
    }
  }

  const toneButton = (tone: PlaybookTone, label: string) => (
    <button
      type="button"
      onClick={() => changeTone(tone)}
      className={`rounded-md px-2 py-1 text-[11px] transition ${
        request.tone === tone
          ? 'bg-neutral-800 text-neutral-100'
          : 'text-neutral-500 hover:text-neutral-300'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Playbook do deck"
      >
        <div className="flex items-start justify-between gap-2 border-b border-neutral-800 p-4">
          <div>
            <h2 className="text-sm font-semibold text-neutral-100">Como jogar este deck</h2>
            <p className="text-[11px] text-neutral-500">
              Playbook gerado por IA a partir das 60 cartas da lista.
            </p>
          </div>
          <div className="flex items-center gap-1">
            {toneButton('short', 'Curto')}
            {toneButton('tactical', 'Tático')}
            <button
              type="button"
              onClick={regenerate}
              disabled={loading}
              title="Gerar novamente (ignora o cache)"
              className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 transition hover:border-neutral-500 disabled:opacity-40"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={copy}
              disabled={!playbook}
              className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 transition hover:border-neutral-500 disabled:opacity-40"
            >
              {copied ? 'copiado' : 'copiar'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-1 text-neutral-500 transition hover:text-neutral-200"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && (
            <div className="flex flex-col items-center gap-2 p-10">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-700 border-t-emerald-400" />
              <p className="text-xs text-neutral-500">
                {request.tone === 'short' ? 'Gerando versão curta…' : 'Analisando o deck…'}
              </p>
            </div>
          )}

          {error && (
            <div className="p-5">
              <p className="text-sm text-red-400">{error.message}</p>
              {error.code === 'missing_key' && (
                <div className="mt-3 space-y-2 rounded-lg border border-neutral-800 bg-neutral-950 p-3 text-[11px] text-neutral-400">
                  <p className="text-neutral-300">Como configurar:</p>
                  <ol className="list-decimal space-y-1 pl-4">
                    <li>
                      Pegue a chave em{' '}
                      <span className="text-neutral-200">platform.deepseek.com</span> → API keys.
                    </li>
                    <li>
                      Crie <code className="text-emerald-300">apps/web/.env.local</code> com{' '}
                      <code className="text-emerald-300">DEEPSEEK_API_KEY=sk-…</code>.
                    </li>
                    <li>Reinicie o `npm run dev`.</li>
                  </ol>
                </div>
              )}
            </div>
          )}

          {playbook && (
            <div>
              <Section title="Gameplan">
                <p className="text-sm leading-relaxed text-neutral-200">{playbook.gameplan}</p>
              </Section>

              {playbook.turns.length > 0 && (
                <Section title="Sequência de turnos">
                  <ol className="space-y-1.5">
                    {playbook.turns.map((step) => (
                      <li key={step.turn} className="flex gap-2 text-xs text-neutral-300">
                        <span className="shrink-0 rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-300">
                          T{step.turn}
                        </span>
                        <span className="leading-relaxed">{step.goal}</span>
                      </li>
                    ))}
                  </ol>
                </Section>
              )}

              {playbook.mulligan && (
                <Section title="Mão inicial e mulligan">
                  <p className="text-xs leading-relaxed text-neutral-300">{playbook.mulligan}</p>
                </Section>
              )}

              {playbook.searchTargets.length > 0 && (
                <Section title="O que buscar">
                  <ul className="space-y-1.5">
                    {playbook.searchTargets.map((target) => (
                      <li key={target.card} className="text-xs text-neutral-300">
                        <span className="font-semibold text-neutral-200">{target.card}</span>
                        <span className="text-neutral-500"> → </span>
                        {target.get.join(', ')}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {playbook.prizeMap.length > 0 && (
                <Section title="Mapa de prêmios">
                  <ul className="space-y-1">
                    {playbook.prizeMap.map((item, index) => (
                      <li key={index} className="text-xs leading-relaxed text-neutral-300">
                        • {item}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {(playbook.strategy.ahead || playbook.strategy.behind) && (
                <Section title="Plano A / Plano B">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2">
                      <p className="text-[10px] font-semibold uppercase text-emerald-300">Na frente</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-neutral-300">
                        {playbook.strategy.ahead || '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2">
                      <p className="text-[10px] font-semibold uppercase text-amber-300">Atrás</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-neutral-300">
                        {playbook.strategy.behind || '—'}
                      </p>
                    </div>
                  </div>
                </Section>
              )}

              {playbook.matchups.length > 0 && (
                <Section title="Matchups (genéricos)">
                  <ul className="space-y-1.5">
                    {playbook.matchups.map((matchup) => (
                      <li key={matchup.archetype} className="text-xs text-neutral-300">
                        <span className="font-semibold text-neutral-200">{matchup.archetype}</span>
                        <span className="text-neutral-500"> — </span>
                        {matchup.approach}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {playbook.combos.length > 0 && (
                <Section title="Combos">
                  <ul className="space-y-2">
                    {playbook.combos.map((combo) => (
                      <li key={combo.name}>
                        <p className="text-xs font-semibold text-neutral-200">{combo.name}</p>
                        <ol className="mt-0.5 list-decimal space-y-0.5 pl-4">
                          {combo.steps.map((step, index) => (
                            <li key={index} className="text-[11px] text-neutral-400">
                              {step}
                            </li>
                          ))}
                        </ol>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {playbook.keyCards.length > 0 && (
                <Section title="Cartas-chave">
                  <ul className="space-y-1">
                    {playbook.keyCards.map((card) => (
                      <li key={card.name} className="text-xs text-neutral-300">
                        <span className="font-semibold text-neutral-200">{card.name}</span>{' '}
                        <span className="text-neutral-400">— {card.why}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {playbook.commonMistakes.length > 0 && (
                <Section title="Erros comuns">
                  <ul className="space-y-1">
                    {playbook.commonMistakes.map((item, index) => (
                      <li key={index} className="text-xs leading-relaxed text-amber-300/90">
                        ⚠ {item}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-800 px-4 py-2 text-[10px] text-neutral-500">
          <span>Sugestão de IA — confira sempre o texto oficial das cartas.</span>
          <span>
            {cached ? 'cache' : ''}
            {usage ? ` · ${usage} tokens` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
