'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnalysisPanel } from './AnalysisPanel';
import { DeckIoModal } from './DeckIoModal';
import { DeckPanel } from './DeckPanel';
import { ImprovementModal } from './ImprovementModal';
import { Logo } from './Logo';
import { PlaybookModal } from './PlaybookModal';
import { PrintingPicker } from './PrintingPicker';
import { SearchPanel } from './SearchPanel';
import { analyzeApi } from '@/lib/client';
import { applySwaps as applyDeckSwaps } from '@pokebot/rules';
import { toPtcgl } from '@/lib/export';
import type {
  AnalyzeResponse,
  DeckEntryInput,
  ImprovementPlan,
  Printing,
  ResolvedCardView,
  SearchCard,
} from '@/lib/types';

const STORAGE_KEY = 'pokebot.deck.v1';

export function Builder() {
  const [entries, setEntries] = useState<DeckEntryInput[]>([]);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [io, setIo] = useState<{ open: boolean; mode: 'import' | 'export' }>({
    open: false,
    mode: 'import',
  });
  const [picker, setPicker] = useState<{
    open: boolean;
    name: string | null;
    entryIndex: number | null;
    ref: { setCode: string | null; localId: string | null } | null;
  }>({ open: false, name: null, entryIndex: null, ref: null });
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [improveOpen, setImproveOpen] = useState(false);
  const [undoEntries, setUndoEntries] = useState<DeckEntryInput[] | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DeckEntryInput[];
        if (Array.isArray(parsed)) {
          setEntries(
            parsed.filter(
              (entry) => entry && typeof entry.name === 'string' && Number(entry.qty) > 0,
            ),
          );
        }
      }
    } catch {
      // storage corrompido: ignora
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // quota cheia: ignora
    }
  }, [entries, ready]);

  useEffect(() => {
    if (entries.length === 0) {
      setAnalysis(null);
      setBusy(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const data = await analyzeApi({ entries }, controller.signal);
        setAnalysis(data);
      } catch {
        // requisição cancelada ou falha de rede
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [entries]);

  const addCard = useCallback((card: SearchCard) => {
    setUndoEntries(null);
    setEntries((previous) => {
      const index = previous.findIndex(
        (entry) => entry.name.toLowerCase() === card.name.toLowerCase(),
      );
      if (index >= 0) {
        const next = [...previous];
        const current = next[index];
        if (!current) return previous;
        next[index] = { ...current, qty: Math.min(current.qty + 1, 99) };
        return next;
      }
      return [
        ...previous,
        {
          qty: 1,
          name: card.name,
          setCode: card.setCode,
          localId: card.localId,
          section: card.category,
        },
      ];
    });
  }, []);

  const changeQty = useCallback((index: number, delta: number) => {
    setUndoEntries(null);
    setEntries((previous) => {
      const next = [...previous];
      const entry = next[index];
      if (!entry) return previous;
      const qty = entry.qty + delta;
      if (qty <= 0) {
        next.splice(index, 1);
        return next;
      }
      next[index] = { ...entry, qty: Math.min(qty, 99) };
      return next;
    });
  }, []);

  const removeAt = useCallback((index: number) => {
    setUndoEntries(null);
    setEntries((previous) => previous.filter((_, position) => position !== index));
  }, []);

  const clear = useCallback(() => {
    if (window.confirm('Limpar o deck inteiro?')) {
      setUndoEntries(null);
      setEntries([]);
    }
  }, []);

  const handleImported = useCallback((result: AnalyzeResponse) => {
    setUndoEntries(null);
    setEntries(
      result.entries.map((entry) => ({
        qty: entry.qty,
        name: entry.name,
        setCode: entry.setCode,
        localId: entry.localId,
        section: entry.category ?? 'unknown',
      })),
    );
    setAnalysis(result);
  }, []);

  const applySwaps = useCallback(
    (swaps: ImprovementPlan['swaps']) => {
      setUndoEntries(entries);
      setEntries(applyDeckSwaps(entries, swaps));
      setImproveOpen(false);
    },
    [entries],
  );

  const undoApply = useCallback(() => {
    if (!undoEntries) return;
    setEntries(undoEntries);
    setUndoEntries(null);
  }, [undoEntries]);

  const viewsByName = useMemo(() => {
    const map: Record<string, ResolvedCardView> = {};
    for (const view of analysis?.entries ?? []) {
      map[view.name.toLowerCase()] = view;
    }
    return map;
  }, [analysis]);

  const openPickerForSearch = useCallback((card: SearchCard) => {
    setPicker({
      open: true,
      name: card.name,
      entryIndex: null,
      ref: { setCode: card.setCode, localId: card.localId },
    });
  }, []);

  const openPickerForEntry = useCallback(
    (index: number) => {
      const entry = entries[index];
      if (!entry) return;
      const view = viewsByName[entry.name.toLowerCase()];
      const resolved = view?.name ?? entry.name;
      setPicker({
        open: true,
        name: resolved,
        entryIndex: index,
        ref: {
          setCode: view?.setCode ?? entry.setCode ?? null,
          localId: view?.localId ?? entry.localId ?? null,
        },
      });
    },
    [entries, viewsByName],
  );

  const applyPrinting = useCallback(
    (printing: Printing) => {
      const index = picker.entryIndex;
      setPicker({ open: false, name: null, entryIndex: null, ref: null });

      if (index !== null) {
        setEntries((previous) =>
          previous.map((entry, position) =>
            position === index
              ? {
                  ...entry,
                  name: printing.name,
                  setCode: printing.setCode,
                  localId: printing.localId,
                }
              : entry,
          ),
        );
        return;
      }

      setEntries((previous) => {
        const target = printing.name.toLowerCase();
        const position = previous.findIndex((entry) => {
          const resolved = viewsByName[entry.name.toLowerCase()]?.name ?? entry.name;
          return resolved.toLowerCase() === target;
        });

        if (position >= 0) {
          const next = [...previous];
          const current = next[position];
          if (!current) return previous;
          next[position] = {
            ...current,
            qty: Math.min(current.qty + 1, 99),
            setCode: printing.setCode,
            localId: printing.localId,
          };
          return next;
        }

        return [
          ...previous,
          {
            qty: 1,
            name: printing.name,
            setCode: printing.setCode,
            localId: printing.localId,
            section: printing.category,
          },
        ];
      });
    },
    [picker.entryIndex, viewsByName],
  );

  const deckCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of entries) {
      map[entry.name.toLowerCase()] = (map[entry.name.toLowerCase()] ?? 0) + entry.qty;
    }
    return map;
  }, [entries]);

  const exportViews = useMemo<ResolvedCardView[]>(
    () =>
      entries.map((entry) => {
        const view = viewsByName[entry.name.toLowerCase()];
        if (view) return { ...view, qty: entry.qty };
        return {
          qty: entry.qty,
          name: entry.name,
          setCode: entry.setCode ?? null,
          localId: entry.localId ?? null,
          cardId: null,
          image: null,
          category: entry.section && entry.section !== 'unknown' ? entry.section : null,
          trainerType: null,
          stage: null,
          standard: true,
          isBasicEnergy: false,
          resolved: false,
          usd: null,
          eur: null,
        };
      }),
    [entries, viewsByName],
  );

  const exportText = useMemo(() => toPtcgl(exportViews), [exportViews]);
  const total = useMemo(
    () => entries.reduce((sum, entry) => sum + entry.qty, 0),
    [entries],
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Logo className="h-5 w-5 rounded-[5px]" />
          <h1 className="text-sm font-semibold text-neutral-100">
            Deck<span className="text-emerald-400">Forge</span>{' '}
            <span className="font-normal text-neutral-500">· deck builder</span>
          </h1>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          {undoEntries && (
            <button
              type="button"
              onClick={undoApply}
              className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-semibold text-amber-300 transition hover:bg-amber-500/20"
            >
              ↶ Desfazer
            </button>
          )}
          <button
            type="button"
            onClick={() => setImproveOpen(true)}
            disabled={total !== 60}
            title={total === 60 ? 'Comparar com o meta e sugerir trocas' : 'Complete as 60 cartas'}
            className="rounded-md bg-emerald-500 px-2 py-1 font-semibold text-neutral-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-600"
          >
            Otimizar
          </button>
          <button
            type="button"
            onClick={() => setPlaybookOpen(true)}
            disabled={total !== 60}
            title={total === 60 ? 'Gerar playbook com IA' : 'Complete as 60 cartas'}
            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:border-neutral-800 disabled:bg-transparent disabled:text-neutral-600"
          >
            Playbook
          </button>
          <span
            className={
              total === 60 ? 'font-semibold text-emerald-400' : 'font-semibold text-amber-400'
            }
          >
            {total}/60
          </span>
          {analysis && (
            <span className={analysis.report.legality.ok ? 'text-emerald-400' : 'text-red-400'}>
              {analysis.report.legality.ok ? '✔ legal' : '✖ ilegal'}
            </span>
          )}
        </div>
      </header>

      <main className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[1.1fr_1fr_0.85fr] lg:overflow-hidden">
        <SearchPanel onAdd={addCard} onPickPrinting={openPickerForSearch} deckCounts={deckCounts} />
        <DeckPanel
          entries={entries}
          views={viewsByName}
          busy={busy}
          onChangeQty={changeQty}
          onRemove={removeAt}
          onPickPrinting={openPickerForEntry}
          onClear={clear}
          onOpenIo={(mode) => setIo({ open: true, mode })}
        />
        <AnalysisPanel analysis={analysis} busy={busy} />
      </main>

      <DeckIoModal
        open={io.open}
        mode={io.mode}
        exportText={exportText}
        onClose={() => setIo((current) => ({ ...current, open: false }))}
        onImported={handleImported}
      />

      <PrintingPicker
        open={picker.open}
        cardName={picker.name}
        current={picker.ref}
        onClose={() => setPicker((current) => ({ ...current, open: false, ref: null }))}
        onSelect={applyPrinting}
      />

      <PlaybookModal
        open={playbookOpen}
        entries={entries}
        onClose={() => setPlaybookOpen(false)}
      />

      <ImprovementModal
        open={improveOpen}
        entries={entries}
        onClose={() => setImproveOpen(false)}
        onApply={applySwaps}
      />
    </div>
  );
}
