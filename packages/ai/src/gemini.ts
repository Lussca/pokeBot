import type {
  CoachInput,
  ImprovementInput,
  ImprovementPlan,
  ImprovementResult,
  ImprovementSwap,
  Playbook,
  PlaybookResult,
} from './types.ts';
import { buildImprovementMessages, buildMessages } from './prompt.ts';
import { aceSpecTotal, cardRequirementMet } from './requirements.ts';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-3.8-flash';
/** Usado quando o principal falha ou bate no limite do plano grátis. */
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
/** O raciocínio do modelo também conta neste limite, por isso a folga. */
const MAX_TOKENS = 16_000;

export class AiError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'AiError';
    this.status = status;
  }
}

const BASIC_ENERGY_NAMES = [
  'Grass',
  'Fire',
  'Water',
  'Lightning',
  'Psychic',
  'Fighting',
  'Darkness',
  'Metal',
  'Fairy',
];

/** "Fire Energy" / "Basic {R} Energy" -> "fire" */
function basicEnergyType(name: string): string | null {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^basic\s+/i, '')
    .trim();
  const match = new RegExp(`^(${BASIC_ENERGY_NAMES.join('|')}) Energy$`, 'i').exec(normalized);
  return match ? (match[1] ?? '').toLowerCase() : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringList(value: unknown, max = 8): string[] {  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim())
    .slice(0, max);
}

export function normalizePlaybook(parsed: unknown, input: CoachInput): Playbook {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new AiError('Resposta da IA não é um objeto JSON.', 502);
  }
  const raw = parsed as Record<string, unknown>;

  const gameplan = asString(raw['gameplan']);
  if (gameplan === '') {
    throw new AiError('Resposta da IA sem gameplan.', 502);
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
  model?: string;
  timeoutMs?: number;
}

/** Extrai JSON mesmo com cerca markdown ou texto ao redor. */
export function extractJson(content: string): unknown {
  let text = content.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) text = fence[1].trim();

  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    throw new Error('JSON inválido');
  }
}

interface ChatResult {
  parsed: unknown;
  usage?: PlaybookResult['usage'];
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; totalTokenCount?: number };
}

function httpError(status: number, detail: string): AiError {
  if (status === 401 || status === 403 || detail.includes('API_KEY_INVALID')) {
    return new AiError('Chave do Gemini inválida ou sem permissão.', 502);
  }
  if (status === 429) {
    return new AiError(
      'Limite grátis do Gemini atingido. Tente em alguns minutos ou amanhã.',
      429,
    );
  }
  return new AiError(`O Gemini respondeu com erro ${status}. Tente novamente.`, 502);
}

async function chatJson(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  options: GenerateOptions,
): Promise<ChatResult> {
  const join = (role: 'system' | 'user'): string =>
    messages
      .filter((message) => message.role === role)
      .map((message) => message.content)
      .join('\n\n');
  const primary = options.model ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL);

  const call = async (model: string, maxOutputTokens: number): Promise<ChatResult> => {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/${model}:generateContent`, {
        method: 'POST',
        // A chave vai no cabeçalho, nunca na URL, para não aparecer em logs.
        headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: join('system') }] },
          contents: [{ role: 'user', parts: [{ text: join('user') }] }],
          generationConfig: { maxOutputTokens, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(options.timeoutMs ?? 120_000),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new AiError('A IA demorou demais para responder.', 504);
      }
      throw new AiError('Falha de rede ao chamar o Gemini.', 502);
    }

    if (!response.ok) {
      // O detalhe fica no log do servidor, não na tela.
      const detail = await response.text().catch(() => '');
      console.error(`[ai] ${model} respondeu ${response.status}:`, detail.slice(0, 500));
      throw httpError(response.status, detail);
    }

    const data = (await response.json()) as GeminiResponse;
    const candidate = data.candidates?.[0];
    const content = (candidate?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('');
    const input = data.usageMetadata?.promptTokenCount ?? 0;
    const total = data.usageMetadata?.totalTokenCount ?? 0;
    try {
      return {
        parsed: extractJson(content),
        usage: { prompt_tokens: input, completion_tokens: total - input, total_tokens: total },
      };
    } catch {
      const reason = data.promptFeedback?.blockReason ?? candidate?.finishReason ?? '?';
      console.warn(`[ai] resposta inválida de ${model} (${reason}):`, content.slice(0, 240));
      throw new AiError('A IA retornou uma resposta incompleta. Tente novamente.', 502);
    }
  };

  try {
    return await call(primary, MAX_TOKENS);
  } catch (error) {
    if (error instanceof AiError && error.message.startsWith('Chave')) throw error;
    // segunda e última tentativa: outro modelo e o dobro de tokens
    return call(FALLBACK_MODEL, MAX_TOKENS * 2);
  }
}

export async function generatePlaybook(
  input: CoachInput,
  options: GenerateOptions,
): Promise<PlaybookResult> {
  const { parsed, usage } = await chatJson(buildMessages(input), options);
  return { playbook: normalizePlaybook(parsed, input), usage };
}

/**
 * Valida as trocas contra o deck e a pool: nomes existentes, cópias disponíveis
 * e mesma quantidade removida/adicionada.
 */
export function normalizeImprovement(
  parsed: unknown,
  input: ImprovementInput,
): ImprovementPlan {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new AiError('Resposta da IA não é um objeto JSON.', 502);
  }
  const raw = parsed as Record<string, unknown>;

  const summary = asString(raw['summary']);
  if (summary === '') {
    throw new AiError('Resposta da IA sem resumo.', 502);
  }

  interface WorkingCard {
    name: string;
    qty: number;
    roles: string[];
    category: 'pokemon' | 'trainer' | 'energy';
    stage: string | null;
    hp: number | null;
    isAceSpec: boolean;
    isRadiant: boolean;
    isPrismStar: boolean;
    isTera: boolean;
  }

  const working = new Map<string, WorkingCard>();
  for (const card of input.cards) {
    const key = card.name.toLowerCase();
    const current = working.get(key);
    if (current) {
      current.qty += card.qty;
    } else {
      working.set(key, {
        name: card.name,
        qty: card.qty,
        roles: card.roles ?? [],
        category: card.category,
        stage: card.stage ?? null,
        hp: card.hp ?? null,
        isAceSpec: Boolean(card.isAceSpec),
        isRadiant: Boolean(card.isRadiant),
        isPrismStar: Boolean(card.isPrismStar),
        isTera: Boolean(card.isTera),
      });
    }
  }

  const pool = new Map(input.pool.map((entry) => [entry.name.toLowerCase(), entry]));
  const PROTECTED_ROLES = ['disruption', 'gust', 'switch', 'recovery'];
  const swaps: ImprovementSwap[] = [];
  let blocked = 0;

  const allowedEnergyTypes = new Set(
    input.neededEnergyTypes.map((type) => type.toLowerCase()),
  );

  const roleCounts = (deck: Map<string, WorkingCard>): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const card of deck.values()) {
      for (const role of card.roles) {
        counts.set(role, (counts.get(role) ?? 0) + card.qty);
      }
    }
    return counts;
  };

  if (Array.isArray(raw['swaps'])) {
    for (const item of raw['swaps']) {
      if (swaps.length >= 6) break;
      const record = item as Record<string, unknown>;
      const out = record['out'] as Record<string, unknown> | undefined;
      const incoming = record['in'] as Record<string, unknown> | undefined;
      if (!out || !incoming) continue;

      const outName = asString(out['name']);
      const inName = asString(incoming['name']);
      if (outName === '' || inName === '') continue;

      const outKey = outName.toLowerCase();
      const inKey = inName.toLowerCase();
      const deckCard = working.get(outKey);
      if (!deckCard) continue; // precisa estar no deck
      const poolCard = pool.get(inKey);
      if (!poolCard) continue; // precisa estar na pool
      if (outKey === inKey) continue;

      const requested = Math.max(1, Math.floor(Number(out['qty']) || 1));
      const offered = Math.max(1, Math.floor(Number(incoming['qty']) || 1));
      const qty = Math.min(requested, offered, deckCard.qty, 4);
      if (!Number.isFinite(qty) || qty <= 0) continue;

      // Simula o deck depois da troca.
      const after = new Map<string, WorkingCard>();
      for (const [key, card] of working) after.set(key, { ...card, roles: [...card.roles] });

      const outCard = after.get(outKey);
      if (!outCard) continue;
      outCard.qty -= qty;
      if (outCard.qty <= 0) after.delete(outKey);

      const existingIn = after.get(inKey);
      if (existingIn) {
        existingIn.qty += qty;
      } else {
        after.set(inKey, {
          name: poolCard.name,
          qty,
          roles: poolCard.roles,
          category: 'trainer',
          stage: null,
          hp: null,
          isAceSpec: poolCard.isAceSpec,
          isRadiant: false,
          isPrismStar: false,
          isTera: Boolean(poolCard.isTera),
        });
      }

      const afterCards = [...after.values()];

      // Não remove energia básica de um tipo exigido pelos ataques do deck.
      const energyType = basicEnergyType(deckCard.name);
      if (energyType && allowedEnergyTypes.has(energyType)) {
        blocked += 1;
        continue;
      }

      // O deck pode ter no máximo 1 ACE SPEC.
      if (aceSpecTotal(afterCards) > 1) {
        blocked += 1;
        continue;
      }

      // Limite de 4 cópias por nome (energia básica é ilimitada).
      const overCopies = [...after.values()].some(
        (card) => card.qty > 4 && !basicEnergyType(card.name),
      );
      if (overCopies) {
        blocked += 1;
        continue;
      }

      // Cartas de busca/evolução precisam de alvo válido no deck.
      if (!cardRequirementMet(poolCard.name, afterCards)) {
        blocked += 1;
        continue;
      }

      // Funções escassas não caem abaixo de 2 cópias.
      const beforeRoles = roleCounts(working);
      const afterRoles = roleCounts(after);
      const violates = PROTECTED_ROLES.some((role) => {
        const before = beforeRoles.get(role) ?? 0;
        const now = afterRoles.get(role) ?? 0;
        return before > 0 && now < 2 && now < before;
      });
      if (violates) {
        blocked += 1;
        continue;
      }

      working.clear();
      for (const [key, card] of after) working.set(key, card);

      swaps.push({
        out: { name: deckCard.name, qty },
        in: { name: poolCard.name, qty },
        why: asString(record['why']),
      });
    }
  }

  const notes = asStringList(raw['notes'], 6);
  if (blocked > 0) {
    notes.push(
      `${blocked} troca(s) descartada(s) por violar regras: limite de 1 ACE SPEC, limite de 4 cópias, alvo inválido de busca ou funções escassas abaixo de 2 cópias.`,
    );
  }

  return {
    summary,
    diagnosis: asStringList(raw['diagnosis'], 6),
    swaps,
    notes,
  };
}

export async function generateImprovement(
  input: ImprovementInput,
  options: GenerateOptions,
): Promise<ImprovementResult> {
  const { parsed, usage } = await chatJson(buildImprovementMessages(input), options);
  return { plan: normalizeImprovement(parsed, input), usage };
}
