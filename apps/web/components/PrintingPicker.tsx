'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { fetchPrintingsApi } from '@/lib/client';
import type { Printing } from '@/lib/types';

interface PrintingPickerProps {
  open: boolean;
  cardName: string | null;
  current: { setCode: string | null; localId: string | null } | null;
  onClose: () => void;
  onSelect: (printing: Printing) => void;
}

function usd(value: number | null): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' }).format(value);
}

export function PrintingPicker({
  open,
  cardName,
  current,
  onClose,
  onSelect,
}: PrintingPickerProps) {
  const [items, setItems] = useState<Printing[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setCode = current?.setCode ?? null;
  const localId = current?.localId ?? null;

  useEffect(() => {
    if (!open || !cardName) return;
    let cancelled = false;
    const controller = new AbortController();

    setLoading(true);
    setError(null);
    setItems([]);

    fetchPrintingsApi(cardName, { setCode, localId }, controller.signal)
      .then((data) => {
        if (!cancelled) setItems(data);
      })
      .catch(() => {
        if (!cancelled) setError('Não foi possível carregar as impressões.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, cardName, setCode, localId]);

  if (!open || !cardName) return null;

  const displayName = items[0]?.namePt ?? cardName;
  const mainItems = items.filter((printing) => printing.sameCard !== false);
  const otherItems = items.filter((printing) => printing.sameCard === false);

  const isCurrent = (printing: Printing): boolean =>
    current?.setCode === printing.setCode && current?.localId === printing.localId;

  const renderPrinting = (printing: Printing): ReactNode => (
    <li key={printing.id}>
      <button
        type="button"
        onClick={() => onSelect(printing)}
        className={`flex w-full items-center gap-3 rounded-lg border p-2 text-left transition ${
          isCurrent(printing)
            ? 'border-emerald-500/60 bg-emerald-500/10'
            : 'border-transparent hover:border-neutral-700 hover:bg-neutral-800/60'
        }`}
      >
        <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-neutral-800">
          {printing.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={printing.image}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-neutral-100">
              {printing.setCode ?? '—'} {printing.localId ?? ''}
            </span>
            {printing.regulationMark && (
              <span className="rounded border border-neutral-700 px-1 text-[10px] text-neutral-400">
                {printing.regulationMark}
              </span>
            )}
            {printing.standard ? (
              <span className="rounded bg-emerald-500/15 px-1 text-[10px] text-emerald-300">
                Standard
              </span>
            ) : printing.cardLegal ? (
              <span
                className="rounded bg-amber-500/15 px-1 text-[10px] text-amber-300"
                title="Impressão com marca antiga, mas esta mesma carta tem impressão legal."
              >
                reimpressão
              </span>
            ) : (
              <span className="rounded bg-red-500/15 px-1 text-[10px] text-red-300">
                fora
              </span>
            )}
            {isCurrent(printing) && (
              <span className="text-[10px] text-emerald-400">atual</span>
            )}
          </div>
          <p className="truncate text-[11px] text-neutral-500">
            {printing.setName ?? ''}
            {printing.rarity ? ` · ${printing.rarity}` : ''}
          </p>
        </div>

        <span className="shrink-0 text-[11px] text-neutral-400">{usd(printing.usd)}</span>
      </button>
    </li>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Impressões de ${displayName}`}
      >
        <div className="flex items-start justify-between border-b border-neutral-800 p-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-100">{displayName}</h2>
            <p className="text-[11px] text-neutral-500">
              Impressões da mesma carta (nome + efeito). Legal se alguma tiver marca válida (H/I/J).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-500 transition hover:text-neutral-200"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {loading && <p className="p-4 text-center text-xs text-neutral-500">Carregando…</p>}
          {error && <p className="p-4 text-center text-xs text-red-400">{error}</p>}
          {!loading && !error && items.length === 0 && (
            <p className="p-4 text-center text-xs text-neutral-500">Nenhuma impressão encontrada.</p>
          )}

          <ul className="space-y-1">{mainItems.map(renderPrinting)}</ul>

          {otherItems.length > 0 && (
            <details className="mt-2 rounded-lg border border-neutral-800">
              <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-neutral-400">
                Outras cartas chamadas {displayName} ({otherItems.length})
              </summary>
              <p className="px-2 text-[10px] text-neutral-600">
                Mesmo nome, efeito diferente — não são reimpressões desta carta.
              </p>
              <ul className="space-y-1 p-1">{otherItems.map(renderPrinting)}</ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
