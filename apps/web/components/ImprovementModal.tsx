'use client';

import { useEffect, useRef, useState } from 'react';
import { CoachError, improveApi } from '@/lib/client';
import { AiUnlock } from './AiUnlock';
import type { DeckEntryInput, ImproveResponse, ImprovementPlan } from '@/lib/types';

interface ImprovementModalProps {
  open: boolean;
  entries: DeckEntryInput[];
  onClose: () => void;
  onApply: (swaps: ImprovementPlan['swaps']) => void;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

const STORAGE_KEY = 'deckforge.improve.instructions';

function toText(data: ImproveResponse): string {
  const lines: string[] = ['AJUSTES PARA O META'];

  if (data.archetype) {
    lines.push(
      data.archetypeSource === 'deck'
        ? `Referência: ${data.archetype.name} (arquétipo detectado no deck, fora do top do meta)`
        : `Referência: ${data.archetype.name} (${pct(data.archetype.share)} do meta, aderência ${pct(data.overlap)})`,
    );
  }
  lines.push('', data.plan.summary, '');

  if (data.plan.diagnosis.length > 0) {
    lines.push('DIAGNÓSTICO');
    for (const item of data.plan.diagnosis) lines.push(`- ${item}`);
    lines.push('');
  }

  if (data.plan.swaps.length > 0) {
    lines.push('TROCAS');
    for (const swap of data.plan.swaps) {
      lines.push(
        `- sai ${swap.out.qty}x ${swap.out.name} → entra ${swap.in.qty}x ${swap.in.name}: ${swap.why}`,
      );
    }
    lines.push('');
  }

  if (data.plan.notes.length > 0) {
    lines.push('OBSERVAÇÕES');
    for (const note of data.plan.notes) lines.push(`- ${note}`);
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

export function ImprovementModal({ open, entries, onClose, onApply }: ImprovementModalProps) {
  const refreshRef = useRef(false);
  const [request, setRequest] = useState<{ instructions: string; id: number }>({
    instructions: '',
    id: 0,
  });
  const [instructions, setInstructions] = useState('');
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ImproveResponse | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) ?? '';
      setInstructions(saved);
      setRequest({ instructions: saved, id: 0 });
    } catch {
      // storage indisponível
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!open || !ready) return;
    const controller = new AbortController();
    const refresh = refreshRef.current;
    refreshRef.current = false;

    setLoading(true);
    setError(null);
    setData(null);
    setCopied(false);

    improveApi(entries, { refresh, instructions: request.instructions }, controller.signal)
      .then((result) => {
        setData(result);
        setSelected(new Set(result.plan.swaps.map((_, index) => index)));
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        const code = caught instanceof CoachError ? caught.code : 'unknown';
        const message =
          caught instanceof Error ? caught.message : 'Não foi possível gerar os ajustes.';
        setError({ code, message });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, entries, request, ready]);

  if (!open) return null;

  function regenerate(): void {
    refreshRef.current = true;
    setRequest((current) => ({ ...current, id: current.id + 1 }));
  }

  function applyInstructions(): void {
    const value = instructions.trim().slice(0, 600);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // storage indisponível
    }
    setRequest((current) => ({ instructions: value, id: current.id + 1 }));
  }

  function toggleSwap(index: number): void {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function toggleAll(): void {
    if (!data) return;
    setSelected((current) =>
      current.size === data.plan.swaps.length
        ? new Set()
        : new Set(data.plan.swaps.map((_, index) => index)),
    );
  }

  async function copy(): Promise<void> {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(toText(data));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard bloqueado
    }
  }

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
        aria-label="Ajustes para o meta"
      >
        <div className="flex items-start justify-between gap-2 border-b border-neutral-800 p-4">
          <div>
            <h2 className="text-sm font-semibold text-neutral-100">Deixar mais competitivo</h2>
            <p className="text-[11px] text-neutral-500">
              Comparação com o meta atual e trocas sugeridas.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (!data || selected.size === 0) return;
                const swaps = data.plan.swaps.filter((_, index) => selected.has(index));
                const confirmed = window.confirm(
                  `Aplicar ${swaps.length} troca(s) ao deck? Você poderá desfazer em seguida.`,
                );
                if (confirmed) onApply(swaps);
              }}
              disabled={!data || selected.size === 0}
              className="rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-neutral-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-600"
            >
              Aplicar{selected.size > 0 ? ` (${selected.size})` : ''}
            </button>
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
              disabled={!data}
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

        <div className="border-b border-neutral-800 px-4 py-3">
          <label
            htmlFor="improve-instructions"
            className="flex items-center justify-between text-[11px] text-neutral-400"
          >
            <span>Instruções para a IA (opcional)</span>
            <span className="text-neutral-600">{instructions.length}/600</span>
          </label>
          <textarea
            id="improve-instructions"
            value={instructions}
            onChange={(event) => setInstructions(event.target.value.slice(0, 600))}
            rows={2}
            disabled={loading}
            placeholder="Ex.: não troque Judge; priorize velocidade; mantenha as 12 energias."
            className="mt-1 w-full resize-none rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-xs text-neutral-200 outline-none transition focus:border-emerald-500 disabled:opacity-50"
          />
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[10px] text-neutral-600">
              Fica salvo e é aplicado quando você gerar.
            </span>
            <button
              type="button"
              onClick={applyInstructions}
              disabled={loading}
              className="shrink-0 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-40"
            >
              Gerar com instruções
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && (
            <div className="flex flex-col items-center gap-2 p-10">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-700 border-t-emerald-400" />
              <p className="text-xs text-neutral-500">Comparando com o meta…</p>
            </div>
          )}

          {error && (
            <div className="p-5">
              <p className={`text-sm ${error.code === 'locked' ? 'text-neutral-300' : 'text-red-400'}`}>
                {error.message}
              </p>
              {error.code === 'locked' && (
                <AiUnlock
                  onUnlock={() => setRequest((current) => ({ ...current, id: current.id + 1 }))}
                />
              )}
              {error.code === 'missing_key' && (
                <p className="mt-2 text-[11px] text-neutral-500">
                  Configure `ANTHROPIC_API_KEY` em `apps/web/.env.local` ou na Vercel.
                </p>
              )}
              {error.code === 'meta_missing' && (
                <p className="mt-2 text-[11px] text-neutral-500">
                  Rode `npm run meta` para baixar o snapshot do Limitless.
                </p>
              )}
            </div>
          )}

          {data && (
            <div>
              {data.archetype && (
                <div className="border-b border-neutral-800 px-4 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-neutral-200">
                      Referência: {data.archetype.name}
                    </span>
                    <span className="shrink-0 text-[10px] text-neutral-500">
                      {data.archetypeSource === 'deck'
                        ? 'fora do meta'
                        : `${pct(data.archetype.share)} do meta`}
                    </span>
                  </div>
                  {data.archetypeSource === 'deck' ? (
                    <p className="mt-1 text-[10px] text-neutral-600">
                      arquétipo detectado no próprio deck · a otimização usa só as cartas do seu
                      deck como referência
                    </p>
                  ) : (
                    <>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.min(100, Math.max(2, data.overlap * 100))}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[10px] text-neutral-600">
                        aderência atual: {pct(data.overlap)}
                      </p>
                    </>
                  )}
                </div>
              )}

              <Section title="Diagnóstico">
                <p className="text-sm leading-relaxed text-neutral-200">{data.plan.summary}</p>
                {data.plan.diagnosis.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {data.plan.diagnosis.map((item, index) => (
                      <li key={index} className="text-[11px] text-neutral-400">
                        • {item}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title={`Trocas sugeridas (${data.plan.swaps.length})`}>
                {data.plan.swaps.length === 0 ? (
                  <p className="text-[11px] text-neutral-500">
                    A IA não propôs trocas — o deck já está alinhado com o arquétipo.
                  </p>
                ) : (
                  <>
                    <div className="mb-2 flex items-center justify-between text-[10px] text-neutral-500">
                      <span>Selecione as que quer aplicar</span>
                      <button
                        type="button"
                        onClick={toggleAll}
                        className="underline decoration-dotted underline-offset-2 transition hover:text-neutral-200"
                      >
                        {selected.size === data.plan.swaps.length ? 'limpar' : 'todas'}
                      </button>
                    </div>
                    <ul className="space-y-2">
                      {data.plan.swaps.map((swap, index) => {
                        const checked = selected.has(index);
                        return (
                          <li
                            key={`${swap.out.name}-${index}`}
                            className={`rounded-lg border p-2 transition ${
                              checked
                                ? 'border-emerald-500/40 bg-neutral-950/60'
                                : 'border-neutral-800 bg-neutral-950/30 opacity-60'
                            }`}
                          >
                            <label className="flex cursor-pointer items-start gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSwap(index)}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-emerald-500"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-red-300">
                                    − {swap.out.qty}x {swap.out.name}
                                  </span>
                                  <span className="text-neutral-600">→</span>
                                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                    + {swap.in.qty}x {swap.in.name}
                                  </span>
                                </div>
                                {swap.why && (
                                  <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                                    {swap.why}
                                  </p>
                                )}
                                {(swap.inText || (swap.inRoles && swap.inRoles.length > 0)) && (
                                  <div className="mt-1 border-t border-neutral-800 pt-1">
                                    {swap.inRoles && swap.inRoles.length > 0 && (
                                      <p className="text-[10px] text-neutral-600">
                                        Função: {swap.inRoles.join(', ')}
                                      </p>
                                    )}
                                    {swap.inText && (
                                      <p className="text-[10px] leading-relaxed text-neutral-600">
                                        <span className="text-neutral-500">Texto oficial:</span>{' '}
                                        {swap.inText.trim().slice(0, 240)}
                                        {swap.inText.length > 240 ? '…' : ''}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </Section>

              {data.plan.notes.length > 0 && (
                <Section title="Observações">
                  <ul className="space-y-1">
                    {data.plan.notes.map((note, index) => (
                      <li key={index} className="text-[11px] text-amber-300/90">
                        ⚠ {note}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-800 px-4 py-2 text-[10px] text-neutral-500">
          <span>Sugestão de IA — confira a legalidade e o texto das cartas.</span>
          <span>
            {data?.cached ? 'cache' : ''}
            {data?.usage?.total_tokens ? ` · ${data.usage.total_tokens} tokens` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
