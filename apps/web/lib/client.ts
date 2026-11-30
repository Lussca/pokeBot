import type { AnalyzeResponse, DeckEntryInput, SearchResponse } from './types';

export async function searchCardsApi(
  params: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const response = await fetch(`/api/cards?${query.toString()}`, { signal });
  if (!response.ok) throw new Error(`Busca falhou (${response.status})`);
  return (await response.json()) as SearchResponse;
}

export async function analyzeApi(
  payload: { entries?: DeckEntryInput[]; text?: string },
  signal?: AbortSignal,
): Promise<AnalyzeResponse> {
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) throw new Error(`Análise falhou (${response.status})`);
  return (await response.json()) as AnalyzeResponse;
}
