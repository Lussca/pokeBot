export interface DeckSwap {
  out: { name: string; qty: number };
  in: { name: string; qty: number };
}

/**
 * Aplica trocas a uma lista de entradas: remove as cartas que saem
 * (apagando a entrada quando a quantidade zera) e soma as que entram.
 * Não valida o tamanho do deck — a validação fica em `validateDeck`.
 */
export function applySwaps<T extends { name: string; qty: number }>(
  entries: readonly T[],
  swaps: readonly DeckSwap[],
): T[] {
  const next = entries.map((entry) => ({ ...entry }));

  for (const swap of swaps) {
    const key = swap.out.name.toLowerCase();
    const index = next.findIndex((entry) => entry.name.toLowerCase() === key);
    const current = next[index];
    if (index < 0 || !current) continue;
    current.qty -= swap.out.qty;
    if (current.qty <= 0) next.splice(index, 1);
  }

  for (const swap of swaps) {
    const key = swap.in.name.toLowerCase();
    const index = next.findIndex((entry) => entry.name.toLowerCase() === key);
    const current = next[index];
    if (index >= 0 && current) {
      current.qty += swap.in.qty;
    } else {
      next.push({ name: swap.in.name, qty: swap.in.qty } as T);
    }
  }

  return next;
}
