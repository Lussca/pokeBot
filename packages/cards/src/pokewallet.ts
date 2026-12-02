/**
 * Cliente mínimo da API PokéWallet (fonte primária opcional).
 * A chave fica só no servidor. Quando o limite gratuito acaba, o sync para e o
 * banco local (TCGdex) continua sendo usado — o fallback é natural.
 */

const DEFAULT_BASE = process.env.POKEWALLET_BASE ?? 'https://api.pokewallet.io';

export class PokewalletRateLimitError extends Error {
  readonly retryAfterSeconds: number | null;

  constructor(message: string, retryAfterSeconds: number | null) {
    super(message);
    this.name = 'PokewalletRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class PokewalletBudgetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PokewalletBudgetError';
  }
}

export interface PokewalletBudget {
  remainingHour: number | null;
  remainingDay: number | null;
}

export interface PokewalletSet {
  name: string;
  set_code: string | null;
  set_id: string;
  card_count: number;
  number_count?: number;
  language: string | null;
  release_date: string | null;
}

export interface PokewalletCardInfo {
  name: string;
  clean_name?: string;
  set_name: string;
  set_code: string | null;
  set_id: string;
  card_number: string | null;
  rarity: string | null;
  card_type: string | null;
  hp: string | null;
  stage: string | null;
  card_text: string | null;
  attacks: string[];
  retreat_cost: string | null;
  product_type: 'card' | 'sealed';
  languages?: Record<string, string[]>;
}

export interface PokewalletPrice {
  sub_type_name?: string;
  variant_type?: string;
  low_price?: number | null;
  mid_price?: number | null;
  market_price?: number | null;
  low?: number | null;
  trend?: number | null;
  avg?: number | null;
  updated_at?: string | null;
}

export interface PokewalletCard {
  id: string;
  card_info: PokewalletCardInfo;
  images?: { languages?: string[]; path?: string; language?: string };
  tcgplayer?: { prices?: PokewalletPrice[]; url?: string } | null;
  cardmarket?: { prices?: PokewalletPrice[]; product_url?: string } | null;
}

export interface PokewalletSetPage {
  cards: PokewalletCard[];
  total: number;
  page: number;
}

interface RequestOptions {
  /** Não bloqueia mesmo se o orçamento estiver na reserva. */
  allowReserve?: boolean;
}

export class PokewalletClient {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly reserve: number;
  budget: PokewalletBudget = { remainingHour: null, remainingDay: null };

  constructor(options: { apiKey?: string; baseUrl?: string; reserve?: number } = {}) {
    this.apiKey = (options.apiKey ?? process.env.POKEWALLET_API_KEY ?? '').trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE).replace(/\/$/, '');
    this.reserve = options.reserve ?? 10;
  }

  get configured(): boolean {
    return this.apiKey !== '';
  }

  private async request<T>(
    path: string,
    params: Record<string, string | number | undefined> = {},
    options: RequestOptions = {},
  ): Promise<T> {
    if (!this.apiKey) {
      throw new PokewalletBudgetError(
        'POKEWALLET_API_KEY não configurada. Crie uma chave grátis em https://pokewallet.io e coloque no .env.local.',
      );
    }

    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }

    const response = await fetch(url, {
      headers: {
        'X-API-Key': this.apiKey,
        'user-agent': 'pokebot/0.1 (projeto pessoal)',
      },
    });

    const remainingHour = Number(response.headers.get('x-ratelimit-remaining-hour'));
    const remainingDay = Number(response.headers.get('x-ratelimit-remaining-day'));
    if (Number.isFinite(remainingHour)) this.budget.remainingHour = remainingHour;
    if (Number.isFinite(remainingDay)) this.budget.remainingDay = remainingDay;

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'));
      throw new PokewalletRateLimitError(
        'Limite de requisições do PokéWallet atingido.',
        Number.isFinite(retryAfter) ? retryAfter : null,
      );
    }

    if (!response.ok) {
      throw new Error(`PokéWallet HTTP ${response.status} em ${path}`);
    }

    if (!options.allowReserve) {
      const hourExhausted =
        this.budget.remainingHour !== null && this.budget.remainingHour <= this.reserve;
      const dayExhausted =
        this.budget.remainingDay !== null && this.budget.remainingDay <= this.reserve;
      if (hourExhausted || dayExhausted) {
        throw new PokewalletBudgetError(
          `Reserva de requisições atingida (hora: ${this.budget.remainingHour ?? '?'}, dia: ${this.budget.remainingDay ?? '?'}).`,
        );
      }
    }

    return (await response.json()) as T;
  }

  async listSets(): Promise<PokewalletSet[]> {
    const data = await this.request<{ data?: PokewalletSet[] }>('/sets', {}, { allowReserve: true });
    return data.data ?? [];
  }

  async listSetCards(
    setCodeOrId: string,
    page = 1,
    limit = 200,
    lang?: string,
  ): Promise<PokewalletSetPage> {
    const data = await this.request<{
      cards?: PokewalletCard[];
      total_cards?: number;
      total?: number;
      page?: number;
    }>(`/sets/${encodeURIComponent(setCodeOrId)}`, { page, limit, lang });

    return {
      cards: data.cards ?? [],
      total: data.total_cards ?? data.total ?? 0,
      page: data.page ?? page,
    };
  }

  async getCard(id: string, lang?: string): Promise<PokewalletCard> {
    const data = await this.request<PokewalletCard>(`/cards/${encodeURIComponent(id)}`, { lang });
    return data;
  }
}

export function formatBudget(budget: PokewalletBudget): string {
  const hour = budget.remainingHour === null ? '?' : budget.remainingHour;
  const day = budget.remainingDay === null ? '?' : budget.remainingDay;
  return `${hour}/hora · ${day}/dia`;
}
