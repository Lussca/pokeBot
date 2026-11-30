import type { CardCategory, DeckEntry, DeckList } from './types.ts';

const HEADERS: Record<string, CardCategory | 'total'> = {
  pokemon: 'pokemon',
  trainer: 'trainer',
  energy: 'energy',
  'total cards': 'total',
  total: 'total',
};

/** Remove acentos e baixa a caixa para comparar cabeçalhos. */
function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

const HEADER = /^([A-Za-zÀ-ÿ ]{2,20})\s*:\s*(\d+)?\s*$/;
const LINE = /^(\d+)\s+(.+)$/;

/**
 * Separa "4 Charizard ex OBF 125" em nome, código do set e número.
 * O código tem 2–6 caracteres maiúsculos (com dígitos/hífen) e o número é numérico
 * com sufixo alfabético opcional (ex.: "TG01", "125a").
 */
const TAIL = /^(.*?)\s+([A-Z][A-Z0-9-]{1,5})\s+([0-9]{1,4}[a-zA-Z]?)$/;

/**
 * Lê uma lista no formato exportado pelo Pokémon TCG Live.
 * Também aceita o formato simples (só quantidade + nome).
 */
export function parseDeckList(raw: string): DeckList {
  const entries: DeckEntry[] = [];
  const warnings: string[] = [];
  let declaredTotal: number | null = null;
  let section: CardCategory | 'unknown' = 'unknown';

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#') || line.startsWith('//')) continue;

    const header = HEADER.exec(line);
    if (header) {
      const key = normalizeHeader(header[1] ?? '');
      const mapped = HEADERS[key];
      if (mapped === 'total') {
        declaredTotal = header[2] ? Number(header[2]) : null;
        continue;
      }
      if (mapped) {
        section = mapped;
        continue;
      }
      warnings.push(`Cabeçalho desconhecido ignorado: "${line}"`);
      continue;
    }

    const match = LINE.exec(line);
    if (!match) {
      warnings.push(`Linha não reconhecida: "${line}"`);
      continue;
    }

    const qty = Number(match[1]);
    const rest = (match[2] ?? '').trim();
    if (!Number.isInteger(qty) || qty <= 0) {
      warnings.push(`Quantidade inválida em: "${line}"`);
      continue;
    }

    const tail = TAIL.exec(rest);
    const name = (tail?.[1] ?? rest).trim();
    if (name === '') {
      warnings.push(`Nome de carta ausente em: "${line}"`);
      continue;
    }

    entries.push({
      qty,
      name,
      setCode: tail ? (tail[2] ?? null) : null,
      localId: tail ? (tail[3] ?? null) : null,
      section,
      line,
    });
  }

  if (entries.length === 0) {
    warnings.push('Nenhuma carta encontrada na lista.');
  }

  return { entries, declaredTotal, raw, warnings };
}

/** Total de cartas somando as quantidades. */
export function totalCards(list: DeckList): number {
  return list.entries.reduce((sum, entry) => sum + entry.qty, 0);
}
