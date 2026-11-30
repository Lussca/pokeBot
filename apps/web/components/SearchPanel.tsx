'use client';

import { useEffect, useState } from 'react';
import { searchCardsApi } from '@/lib/client';
import type { Category, SearchCard } from '@/lib/types';

interface SearchPanelProps {
  onAdd: (card: SearchCard) => void;
  onPickPrinting: (card: SearchCard) => void;
  deckCounts: Record<string, number>;
}

const PAGE_SIZE = 36;

const CATEGORY_LABEL: Record<Category, string> = {
  pokemon: 'Pokémon',
  trainer: 'Treinador',
  energy: 'Energia',
};

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
        active
          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
          : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600 hover:text-neutral-200'
      }`}
    >
      {children}
    </button>
  );
}

function money(value: number | null): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' }).format(value);
}

function CardTile({
  card,
  qty,
  onAdd,
  onPickPrinting,
}: {
  card: SearchCard;
  qty: number;
  onAdd: (card: SearchCard) => void;
  onPickPrinting: (card: SearchCard) => void;
}) {
  return (
    <div className="group relative overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950 transition hover:border-emerald-500/60 hover:shadow-lg hover:shadow-emerald-500/5">
      <button
        type="button"
        onClick={() => onAdd(card)}
        title={`${card.namePt ?? card.name} · ${card.setCode ?? ''} ${card.localId ?? ''}`}
        className="flex w-full flex-col text-left"
      >
        <div className="relative aspect-[5/7] w-full bg-neutral-900">
          {card.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.image}
              alt={card.name}
              loading="lazy"
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="flex h-full items-center justify-center px-2 text-center text-[11px] text-neutral-500">
              {card.name}
            </div>
          )}
          {qty > 0 && (
            <span className="absolute right-1 top-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-neutral-950">
              {qty}
            </span>
          )}
          <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 py-0.5 text-[10px] text-neutral-300">
            {card.setCode ?? '—'} {card.localId ?? ''}
          </span>
        </div>
        <div className="flex flex-col gap-0.5 p-1.5">
          <span className="truncate text-[11px] font-medium text-neutral-200">
            {card.namePt ?? card.name}
          </span>
          <span className="text-[10px] text-neutral-500">
            {card.trainerType ?? card.stage ?? card.category} · {money(card.usd)}
          </span>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onPickPrinting(card)}
        title="Escolher impressão"
        className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-neutral-300 opacity-0 transition hover:text-emerald-300 group-hover:opacity-100"
      >
        edições{card.printings > 1 ? ` ${card.printings}` : ''}
      </button>
    </div>
  );
}

export function SearchPanel({ onAdd, onPickPrinting, deckCounts }: SearchPanelProps) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<'' | Category>('');
  const [stage, setStage] = useState('');
  const [trainerType, setTrainerType] = useState('');
  const [standardOnly, setStandardOnly] = useState(true);

  const [items, setItems] = useState<SearchCard[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await searchCardsApi(
          {
            q,
            category: category || undefined,
            stage: stage || undefined,
            trainerType: trainerType || undefined,
            standardOnly: standardOnly ? 'true' : 'false',
            limit: PAGE_SIZE,
            offset: 0,
          },
          controller.signal,
        );
        setItems(data.items);
        setTotal(data.total);
      } catch (caught) {
        if (!controller.signal.aborted) setError('Não foi possível buscar as cartas.');
        void caught;
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, category, stage, trainerType, standardOnly]);

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await searchCardsApi({
        q,
        category: category || undefined,
        stage: stage || undefined,
        trainerType: trainerType || undefined,
        standardOnly: standardOnly ? 'true' : 'false',
        limit: PAGE_SIZE,
        offset: items.length,
      });
      setItems((current) => [...current, ...data.items]);
      setTotal(data.total);
    } catch {
      setError('Não foi possível carregar mais cartas.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="flex max-h-[75vh] min-h-0 flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900/40 lg:max-h-none">
      <div className="space-y-2 border-b border-neutral-800 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-200">Buscar cartas</h2>
          <span className="text-[11px] text-neutral-500">{total} nome(s)</span>
        </div>

        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Ex.: Maca Noturna, Ultra Ball…"
          className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-emerald-500"
        />

        <div className="flex flex-wrap gap-1">
          <Chip
            active={category === ''}
            onClick={() => {
              setCategory('');
              setStage('');
              setTrainerType('');
            }}
          >
            Todas
          </Chip>
          {(Object.keys(CATEGORY_LABEL) as Category[]).map((value) => (
            <Chip
              key={value}
              active={category === value}
              onClick={() => {
                setCategory(value);
                setStage('');
                setTrainerType('');
              }}
            >
              {CATEGORY_LABEL[value]}
            </Chip>
          ))}
        </div>

        {category === 'pokemon' && (
          <div className="flex flex-wrap gap-1">
            {[
              ['basic', 'Básico'],
              ['stage1', 'Estágio 1'],
              ['stage2', 'Estágio 2'],
            ].map(([value, label]) => (
              <Chip
                key={value}
                active={stage === value}
                onClick={() => setStage((current) => (current === value ? '' : value))}
              >
                {label}
              </Chip>
            ))}
          </div>
        )}

        {category === 'trainer' && (
          <div className="flex flex-wrap gap-1">
            {[
              ['item', 'Item'],
              ['supporter', 'Supporter'],
              ['stadium', 'Estádio'],
              ['tool', 'Ferramenta'],
            ].map(([value, label]) => (
              <Chip
                key={value}
                active={trainerType === value}
                onClick={() => setTrainerType((current) => (current === value ? '' : value))}
              >
                {label}
              </Chip>
            ))}
          </div>
        )}

        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-neutral-400">
          <input
            type="checkbox"
            checked={standardOnly}
            onChange={(event) => setStandardOnly(event.target.checked)}
            className="h-3.5 w-3.5 accent-emerald-500"
          />
          Somente Standard
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error && <p className="p-2 text-xs text-red-400">{error}</p>}

        <div className="grid grid-cols-3 gap-2">
          {items.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              qty={deckCounts[card.name.toLowerCase()] ?? 0}
              onAdd={onAdd}
              onPickPrinting={onPickPrinting}
            />
          ))}
        </div>

        {!loading && items.length === 0 && !error && (
          <p className="p-4 text-center text-xs text-neutral-500">Nenhuma carta encontrada.</p>
        )}

        {loading && <p className="p-3 text-center text-xs text-neutral-500">Buscando…</p>}

        {items.length > 0 && items.length < total && (
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="mt-2 w-full rounded-lg border border-neutral-700 py-2 text-xs text-neutral-300 transition hover:border-neutral-500 disabled:opacity-50"
          >
            {loadingMore ? 'Carregando…' : `Carregar mais (${total - items.length})`}
          </button>
        )}
      </div>
    </section>
  );
}
