'use client';

import { useEffect, useState } from 'react';
import { analyzeApi } from '@/lib/client';
import type { AnalyzeResponse } from '@/lib/types';

interface DeckIoModalProps {
  open: boolean;
  mode: 'import' | 'export';
  exportText: string;
  onClose: () => void;
  onImported: (analysis: AnalyzeResponse) => void;
}

export function DeckIoModal({
  open,
  mode,
  exportText,
  onClose,
  onImported,
}: DeckIoModalProps) {
  const [tab, setTab] = useState<'import' | 'export'>(mode);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTab(mode);
    setText('');
    setError(null);
    setCopied(false);
    // não depende de exportText: o painel de exportação lê o valor direto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  if (!open) return null;

  async function handleImport() {
    if (busy) return;
    if (text.trim() === '') {
      setError('Cole a lista antes de importar.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const analysis = await analyzeApi({ text });
      onImported(analysis);
      onClose();
    } catch {
      setError('Não foi possível analisar a lista.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Não foi possível copiar. Selecione o texto manualmente.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-1">
            {(['import', 'export'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                className={`rounded-md px-3 py-1 text-xs transition ${
                  tab === value
                    ? 'bg-neutral-800 text-neutral-100'
                    : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                {value === 'import' ? 'Importar' : 'Exportar'}
              </button>
            ))}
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

        {tab === 'import' ? (
          <>
            <p className="mb-2 text-[11px] text-neutral-500">
              Cole a lista no formato do Pokémon TCG Live (ou apenas “quantidade + nome”).
            </p>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={12}
              placeholder={'4 Dreepy TWM 128\n3 Drakloak TWM 129\n…'}
              className="w-full resize-none rounded-lg border border-neutral-700 bg-neutral-950 p-3 font-mono text-xs text-neutral-200 outline-none focus:border-emerald-500"
            />
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={busy}
                className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-neutral-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy ? 'Analisando…' : 'Importar lista'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mb-2 text-[11px] text-neutral-500">
              Formato pronto para colar no Pokémon TCG Live.
            </p>
            <textarea
              readOnly
              value={exportText}
              rows={12}
              className="w-full resize-none rounded-lg border border-neutral-700 bg-neutral-950 p-3 font-mono text-xs text-neutral-200"
            />
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-neutral-950 transition hover:bg-emerald-400"
              >
                {copied ? 'Copiado!' : 'Copiar'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
