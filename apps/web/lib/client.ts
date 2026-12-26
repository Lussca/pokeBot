import type {
  AnalyzeResponse,
  CoachResponse,
  DeckEntryInput,
  ImproveResponse,
  PlaybookTone,
  Printing,
  SearchResponse,
} from './types';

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

export async function fetchPrintingsApi(
  name: string,
  reference?: { setCode?: string | null; localId?: string | null },
  signal?: AbortSignal,
): Promise<Printing[]> {
  const params = new URLSearchParams({ name });
  if (reference?.setCode) params.set('set', reference.setCode);
  if (reference?.localId) params.set('num', reference.localId);
  const response = await fetch(`/api/printings?${params.toString()}`, { signal });
  if (!response.ok) throw new Error(`Impressões falharam (${response.status})`);
  const data = (await response.json()) as { items: Printing[] };
  return data.items;
}

export class CoachError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'CoachError';
    this.code = code;
  }
}

export async function unlockAiApi(password: string): Promise<void> {
  const response = await fetch('/api/unlock', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (response.ok) return;
  const data = (await response.json().catch(() => ({}))) as { message?: string };
  throw new Error(data.message ?? 'Não foi possível liberar a IA.');
}

export async function coachApi(
  entries: DeckEntryInput[],
  options: { tone?: PlaybookTone; refresh?: boolean } = {},
  signal?: AbortSignal,
): Promise<CoachResponse> {
  const response = await fetch('/api/coach', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      entries,
      tone: options.tone ?? 'tactical',
      refresh: Boolean(options.refresh),
    }),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Partial<CoachResponse> & {
    error?: string;
    message?: string;
  };

  if (!response.ok || !data.playbook) {
    throw new CoachError(
      data.message ?? 'Não foi possível gerar o playbook.',
      data.error ?? 'unknown',
    );
  }

  return {
    playbook: data.playbook,
    cached: Boolean(data.cached),
    usage: data.usage,
  };
}

export async function improveApi(
  entries: DeckEntryInput[],
  options: { refresh?: boolean; instructions?: string } = {},
  signal?: AbortSignal,
): Promise<ImproveResponse> {
  const response = await fetch('/api/improve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      entries,
      refresh: Boolean(options.refresh),
      instructions: options.instructions ?? '',
    }),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Partial<ImproveResponse> & {
    error?: string;
    message?: string;
  };

  if (!response.ok || !data.plan) {
    throw new CoachError(
      data.message ?? 'Não foi possível gerar os ajustes.',
      data.error ?? 'unknown',
    );
  }

  return {
    plan: data.plan,
    cached: Boolean(data.cached),
    usage: data.usage,
    archetype: data.archetype ?? null,
    archetypeSource: data.archetypeSource ?? null,
    overlap: data.overlap ?? 0,
  };
}
