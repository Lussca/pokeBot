/** URLs de imagem das cartas: TCGdex como base e pokemontcg.io como fallback. */

export function tcgdexImage(base: string | null, size: 'low' | 'high' = 'low'): string | null {
  return base ? `${base}/${size}.webp` : null;
}

/**
 * Converte o id de set do TCGdex para o do pokemontcg.io:
 * `sv08` → `sv8`, `me01` → `me1`, `sv08.5` → `sv8pt5`.
 */
export function pokemonTcgSetId(setId: string): string {
  return setId
    .trim()
    .toLowerCase()
    .replace(/^([a-z]+)0+(\d)/, '$1$2')
    .replace(/\.(\d+)([a-z]*)/g, 'pt$1$2');
}

/** Números numéricos perdem os zeros à esquerda; promos mantêm caixa alta. */
export function pokemonTcgNumber(localId: string): string {
  const value = localId.trim();
  return /^\d+$/.test(value) ? String(Number(value)) : value.toUpperCase();
}

export function pokemonTcgImage(
  setId: string | null,
  localId: string | null,
): string | null {
  if (!setId || !localId) return null;
  return `https://images.pokemontcg.io/${pokemonTcgSetId(setId)}/${encodeURIComponent(
    pokemonTcgNumber(localId),
  )}.png`;
}

/** imagem principal (webp do TCGdex) ou fallback (png do pokemontcg.io). */
export function cardImageUrl(
  imageBase: string | null,
  setId: string | null,
  localId: string | null,
): string | null {
  return tcgdexImage(imageBase) ?? pokemonTcgImage(setId, localId);
}
