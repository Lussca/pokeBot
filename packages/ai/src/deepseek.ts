import type { CoachInput, Playbook, PlaybookResult } from './types.ts';
import { buildMessages } from './prompt.ts';

const DEFAULT_BASE = process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com';
const DEFAULT_MODEL = process.env.DEEPSEEK_MODEL ?? 'deepseek-chat';

export class DeepSeekError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'DeepSeekError';
    this.status = status;
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringList(value: unknown, max = 8): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim())
    .slice(0, max);
}

export function normalizePlaybook(parsed: unknown, input: CoachInput): Playbook {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new DeepSeekError('Resposta da IA não é um objeto JSON.', 502);
  }
  const raw = parsed as Record<string, unknown>;

  const gameplan = asString(raw['gameplan']);
  if (gameplan === '') {
    throw new DeepSeekError('Resposta da IA sem gameplan.', 502);
  }

  const deckNames = new Set(
    input.cards.map((card) => card.name.toLowerCase()),
  );
  const isInDeck = (name: string): boolean => deckNames.has(name.toLowerCase());

  const searchTargets = Array.isArray(raw['searchTargets'])
    ? raw['searchTargets']
        .map((item) => {
          const record = item as Record<string, unknown>;
          const card = asString(record['card']);
          if (card === '' || !isInDeck(card)) return null;
          const get = asStringList(record['get'], 6).filter(isInDeck);
          if (get.length === 0) return null;
          return { card, get };
        })
        .filter((item): item is { card: string; get: string[] } => item !== null)
        .slice(0, 5)
    : [];

  const strategyRecord =
    typeof raw['strategy'] === 'object' && raw['strategy'] !== null
      ? (raw['strategy'] as Record<string, unknown>)
      : {};
  const strategy = {
    ahead: asString(strategyRecord['ahead']),
    behind: asString(strategyRecord['behind']),
  };

  const matchups = Array.isArray(raw['matchups'])
    ? raw['matchups']
        .map((item) => {
          const record = item as Record<string, unknown>;
          const archetype = asString(record['archetype']);
          const approach = asString(record['approach']);
          if (archetype === '' || approach === '') return null;
          return { archetype, approach };
        })
        .filter((item): item is { archetype: string; approach: string } => item !== null)
        .slice(0, 5)
    : [];

  const turns = Array.isArray(raw['turns'])
    ? raw['turns']
        .map((item) => {
          const record = item as Record<string, unknown>;
          const turn = Number(record['turn']);
          const goal = asString(record['goal']);
          if (!Number.isFinite(turn) || goal === '') return null;
          return { turn, goal };
        })
        .filter((item): item is { turn: number; goal: string } => item !== null)
        .slice(0, 6)
    : [];

  const combos = Array.isArray(raw['combos'])
    ? raw['combos']
        .map((item) => {
          const record = item as Record<string, unknown>;
          const name = asString(record['name']);
          const steps = asStringList(record['steps'], 6);
          if (name === '' || steps.length === 0) return null;
          return { name, steps };
        })
        .filter((item): item is { name: string; steps: string[] } => item !== null)
        .slice(0, 6)
    : [];

  const keyCards = Array.isArray(raw['keyCards'])
    ? raw['keyCards']
        .map((item) => {
          const record = item as Record<string, unknown>;
          const name = asString(record['name']);
          const why = asString(record['why']);
          if (name === '' || why === '') return null;
          // descarta nomes que não existem no deck (anti-alucinação)
          if (!deckNames.has(name.toLowerCase())) return null;
          return { name, why };
        })
        .filter((item): item is { name: string; why: string } => item !== null)
        .slice(0, 6)
    : [];

  return {
    gameplan,
    turns,
    mulligan: asString(raw['mulligan']),
    searchTargets,
    prizeMap: asStringList(raw['prizeMap'], 8),
    strategy,
    matchups,
    combos,
    commonMistakes: asStringList(raw['commonMistakes'], 8),
    keyCards,
  };
}

export interface GenerateOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
}

export async function generatePlaybook(
  input: CoachInput,
  options: GenerateOptions,
): Promise<PlaybookResult> {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE).replace(/\/+$/, '');
  const model = options.model ?? DEFAULT_MODEL;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 30_000);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: buildMessages(input),
        response_format: { type: 'json_object' },
        temperature: 0.3,
        max_tokens: input.tone === 'short' ? 900 : 1800,
      }),
      signal: timeout,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new DeepSeekError('A IA demorou demais para responder.', 504);
    }
    throw new DeepSeekError('Falha de rede ao chamar a DeepSeek.', 502);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const message =
      response.status === 401
        ? 'Chave da DeepSeek inválida.'
        : `DeepSeek respondeu ${response.status}.`;
    throw new DeepSeekError(`${message} ${detail.slice(0, 200)}`.trim(), response.status === 401 ? 401 : 502);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: PlaybookResult['usage'];
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new DeepSeekError('Resposta vazia da DeepSeek.', 502);

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new DeepSeekError('A IA não retornou JSON válido.', 502);
  }

  return { playbook: normalizePlaybook(parsed, input), usage: data.usage };
}
