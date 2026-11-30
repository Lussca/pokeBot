'use client';

import type { DeckEntryInput, ResolvedCardView } from '@/lib/types';

interface DeckPanelProps {
  entries: DeckEntryInput[];
  views: Record<string, ResolvedCardView> | null;
  busy: boolean;
  onChangeQty: (index: number, delta: number) => void;
  onRemove: (index: number) => void;
  onPickPrinting: (index: number) => void;
  onClear: () => void;
  onOpenIo: (mode: 'import' | 'export') => void;
}

const GROUPS: Array<{ key: string; label: string }> = [
  { key: 'pokemon', label: 'Pokémon' },
  { key: 'trainer', label: 'Treinador' },
  { key: 'energy', label: 'Energia' },
  { key: 'unknown', label: 'Não resolvidas' },
];

function usd(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' }).format(value);
}

export function DeckPanel({
  entries,
  views,
  busy,
  onChangeQty,
  onRemove,
  onPickPrinting,
  onClear,
  onOpenIo,
}: DeckPanelProps) {
  const total = entries.reduce((sum, entry) => sum + entry.qty, 0);
  const complete = total === 60;

  return (
    <section className="flex max-h-[75vh] min-h-0 flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900/40 lg:max-h-none">
      <div className="flex items-center justify-between gap-2 border-b border-neutral-800 p-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-neutral-200">Meu deck</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              complete
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {total}/60
          </span>
          {busy && <span className="text-[10px] text-neutral-500">analisando…</span>}
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => onOpenIo('import')}
            className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 transition hover:border-neutral-500"
          >
            Importar
          </button>
          <button
            type="button"
            onClick={() => onOpenIo('export')}
            disabled={entries.length === 0}
            className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 transition hover:border-neutral-500 disabled:opacity-40"
          >
            Exportar
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={entries.length === 0}
            className="rounded-md border border-neutral-800 px-2 py-1 text-[11px] text-neutral-500 transition hover:border-red-500/50 hover:text-red-400 disabled:opacity-40"
          >
            Limpar
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {entries.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-sm text-neutral-400">Deck vazio</p>
            <p className="text-xs text-neutral-600">
              Clique nas cartas à esquerda para adicionar, ou importe uma lista do PTCGL.
            </p>
          </div>
        )}

        {GROUPS.map((group) => {
          const rows = entries
            .map((entry, index) => ({
              entry,
              index,
              view: views?.[entry.name.toLowerCase()],
            }))
            .filter(({ entry, view }) => {
              const category = view?.category ?? entry.section ?? 'unknown';
              return category === group.key;
            });

          if (rows.length === 0) return null;
          const count = rows.reduce((sum, row) => sum + row.entry.qty, 0);

          return (
            <div key={group.key} className="mb-2">
              <div className="flex items-center justify-between px-1 py-1">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                  {group.label}
                </h3>
                <span className="text-[10px] text-neutral-600">{count}</span>
              </div>

              <ul className="space-y-0.5">
                {rows.map(({ entry, index, view }) => {
                  const unresolved = view ? !view.resolved : false;
                  const overCopies = entry.qty > 4 && !view?.isBasicEnergy;

                  return (
                    <li
                      key={`${entry.name}-${index}`}
                      className={`group flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-neutral-800/60 ${
                        unresolved ? 'bg-red-500/5' : ''
                      }`}
                    >
                      <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-neutral-800">
                        {view?.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={view.image}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-xs ${unresolved ? 'text-red-400' : 'text-neutral-200'}`}
                        >
                          {entry.name}
                        </p>
                        <div className="flex items-center gap-1 text-[10px] text-neutral-500">
                          <button
                            type="button"
                            onClick={() => onPickPrinting(index)}
                            title="Escolher impressão"
                            className="truncate underline decoration-neutral-600 decoration-dotted underline-offset-2 transition hover:text-neutral-300"
                          >
                            {view?.setCode ?? entry.setCode ?? '—'}{' '}
                            {view?.localId ?? entry.localId ?? ''}
                          </button>
                          {overCopies && <span className="text-amber-400">· +4</span>}
                          {unresolved && <span className="text-red-400">· não encontrada</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onChangeQty(index, -1)}
                          className="h-6 w-6 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500"
                          aria-label={`Remover 1 de ${entry.name}`}
                        >
                          −
                        </button>
                        <span className="w-5 text-center text-xs font-semibold text-neutral-200">
                          {entry.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onChangeQty(index, 1)}
                          className="h-6 w-6 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500"
                          aria-label={`Adicionar 1 de ${entry.name}`}
                        >
                          +
                        </button>
                      </div>

                      <div className="w-14 text-right text-[10px] text-neutral-500">
                        {view?.usd != null ? usd(view.usd * entry.qty) : ''}
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemove(index)}
                        className="opacity-0 transition group-hover:opacity-100"
                        aria-label={`Remover ${entry.name}`}
                      >
                        <span className="text-xs text-neutral-500 hover:text-red-400">✕</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
