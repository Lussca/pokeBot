/**
 * Identidade funcional de uma carta (para separar reimpressões de cartas
 * diferentes que só compartilham o nome, ex.: os vários Victini).
 *
 * O nome sozinho não basta: "Victini" tem dezenas de cartas com ataques
 * diferentes. Duas impressões são a mesma carta quando nome, categoria, HP,
 * estágio, evolução, texto, ataques e habilidades coincidem.
 */

export interface CardIdentityFields {
  name?: string | null;
  category?: string | null;
  hp?: number | null;
  stage?: string | null;
  evolvesFrom?: string | null;
  trainerType?: string | null;
  energyType?: string | null;
  text?: string | null;
  /** JSON bruto dos ataques (como está na base). */
  attacks?: string | null;
  /** JSON bruto das habilidades (como está na base). */
  abilities?: string | null;
}

function normalize(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).toLowerCase().replace(/\s+/g, ' ').trim();
}

export function cardFingerprint(card: CardIdentityFields): string {
  return [
    normalize(card.name),
    normalize(card.category),
    normalize(card.hp),
    normalize(card.stage),
    normalize(card.evolvesFrom),
    normalize(card.trainerType),
    normalize(card.energyType),
    normalize(card.text),
    normalize(card.attacks),
    normalize(card.abilities),
  ].join('|');
}
