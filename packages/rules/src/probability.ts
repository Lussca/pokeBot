/** Combinações C(n, k) — n pequeno (≤ 60), seguro em ponto flutuante. */
export function combination(n: number, k: number): number {
  if (k < 0 || n < 0 || k > n) return 0;
  const kk = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= kk; i++) {
    result = (result * (n - kk + i)) / i;
  }
  return result;
}

/**
 * P(X ≥ k) numa hipergeométrica: população de `population` cartas,
 * `successes` cópias do que interessa, `draws` cartas compradas.
 */
export function hypergeometricAtLeast(
  k: number,
  population: number,
  successes: number,
  draws: number,
): number {
  if (k <= 0) return 1;
  const maxHits = Math.min(successes, draws);
  if (k > maxHits) return 0;
  const denominator = combination(population, draws);
  if (denominator === 0) return 0;
  let sum = 0;
  for (let hits = k; hits <= maxHits; hits++) {
    sum += (combination(successes, hits) * combination(population - successes, draws - hits)) / denominator;
  }
  return Math.min(1, Math.max(0, sum));
}

/** P(de abrir a mão com pelo menos 1 Básico). */
export function probOpeningWithBasic(
  deckSize: number,
  basics: number,
  handSize = 7,
): number {
  return hypergeometricAtLeast(1, deckSize, basics, handSize);
}

/** Número esperado de mulligans até achar um Básico (distribuição geométrica). */
export function expectedMulligans(probOpen: number): number {
  if (probOpen <= 0) return Number.POSITIVE_INFINITY;
  if (probOpen >= 1) return 0;
  return (1 - probOpen) / probOpen;
}

/**
 * P(achar ao menos `copies` de uma carta até o turno `turn`).
 * Aproximação: 7 cartas iniciais + 1 compra por turno, sem thinning nem busca.
 */
export function probDrawByTurn(
  copies: number,
  deckSize: number,
  turn: number,
  opening = 7,
): number {
  const draws = opening + Math.max(0, turn);
  return hypergeometricAtLeast(1, deckSize, copies, Math.min(draws, deckSize));
}
