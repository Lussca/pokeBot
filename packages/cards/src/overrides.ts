/**
 * Correções de texto para cartas que a TCGdex entrega sem efeito.
 * Aplicadas na ingestão; o nome é a chave (todas as impressões compartilham o texto).
 */
export const TEXT_OVERRIDES: Record<string, string> = {
  'Legendary Pyroduct':
    "Evolution Pokémon in play (both yours and your opponent's) have no Abilities.",
};
