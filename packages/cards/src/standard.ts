/**
 * Legalidade Standard derivada dos dados, porque a fonte (TCGdex) demora a marcar
 * sets recém-lançados. Critérios, em ordem:
 *
 *  1. `legal.standard` da fonte (quando já atualizado);
 *  2. set majoritariamente legal — se ≥80% das cartas do set já estão marcadas como
 *     Standard, o set inteiro é legal (corrige erros pontuais de marca, ex.: Judge DRI);
 *  3. marca de regulação ativa (as marcas que hoje dominam o formato);
 *  4. data de lançamento — apenas para **expansões principais** sem marca (ou com
 *     marca mais nova que todas as ativas). Ex.: `me06` (Delta Reign).
 *
 * Energia básica é sempre legal.
 */

export interface StandardInput {
  standard: boolean;
  regulationMark: string | null;
  releaseDate: string | null;
  isBasicEnergy: boolean;
  setId: string | null;
  serieId: string | null;
}

export interface StandardComputation {
  standard: boolean[];
  inferred: number;
  cutoff: string | null;
  activeMarks: string[];
  maxActiveMark: string | null;
}

const MIN_MARK_SAMPLE = 10;
const MARK_ACTIVE_RATIO = 0.5;
const MIN_SET_SAMPLE = 20;
const SET_LEGAL_RATIO = 0.8;

/** `sv08`, `me06`, `sv10.5` — mas não `svp`, `mep`, `mfb`, `30th-c`. */
export function isMainExpansion(setId: string | null, serieId: string | null): boolean {
  if (!setId || !serieId) return false;
  const escaped = serieId.replace(/[^a-zA-Z0-9]/g, '');
  if (escaped === '') return false;
  return new RegExp(`^${escaped}\\d`, 'i').test(setId);
}

export function computeStandard(cards: readonly StandardInput[]): StandardComputation {
  const markStats = new Map<string, { total: number; standard: number }>();
  const setStats = new Map<
    string,
    { date: string; total: number; marked: number; standard: number; main: boolean }
  >();

  for (const card of cards) {
    if (card.regulationMark) {
      const stats = markStats.get(card.regulationMark) ?? { total: 0, standard: 0 };
      stats.total += 1;
      if (card.standard) stats.standard += 1;
      markStats.set(card.regulationMark, stats);
    }

    if (card.setId && card.releaseDate) {
      const stats = setStats.get(card.setId) ?? {
        date: card.releaseDate,
        total: 0,
        marked: 0,
        standard: 0,
        main: isMainExpansion(card.setId, card.serieId),
      };
      stats.total += 1;
      if (card.regulationMark) stats.marked += 1;
      if (card.standard) stats.standard += 1;
      setStats.set(card.setId, stats);
    }
  }

  const activeMarks = [...markStats.entries()]
    .filter(
      ([, stats]) =>
        stats.total >= MIN_MARK_SAMPLE && stats.standard / stats.total >= MARK_ACTIVE_RATIO,
    )
    .map(([mark]) => mark)
    .sort();
  const maxActiveMark = activeMarks.length > 0 ? (activeMarks.at(-1) ?? null) : null;

  // Início da janela = lançamento da expansão principal legal mais antiga.
  // Sets promocionais e coleções não entram, para não puxar a data para trás.
  const cutoffCandidates = [...setStats.values()]
    .filter(
      (stats) =>
        stats.main &&
        stats.marked >= MIN_SET_SAMPLE &&
        stats.standard / stats.total >= SET_LEGAL_RATIO,
    )
    .map((stats) => stats.date)
    .sort();
  const cutoff = cutoffCandidates[0] ?? null;

  const legalSets = new Set(
    [...setStats.entries()]
      .filter(
        ([, stats]) =>
          stats.marked >= MIN_SET_SAMPLE && stats.standard / stats.total >= SET_LEGAL_RATIO,
      )
      .map(([setId]) => setId),
  );

  const activeSet = new Set(activeMarks);
  let inferred = 0;

  const standard = cards.map((card) => {
    if (card.standard) return true;
    if (card.isBasicEnergy) {
      inferred += 1;
      return true;
    }

    if (card.setId && legalSets.has(card.setId)) {
      inferred += 1;
      return true;
    }

    const mark = card.regulationMark;
    if (mark && activeSet.has(mark)) {
      inferred += 1;
      return true;
    }

    const main = isMainExpansion(card.setId, card.serieId);
    const newerThanWindow =
      main &&
      (!mark || (maxActiveMark !== null && mark > maxActiveMark)) &&
      cutoff !== null &&
      card.releaseDate !== null &&
      card.releaseDate >= cutoff;

    if (newerThanWindow) {
      inferred += 1;
      return true;
    }

    return false;
  });

  return { standard, inferred, cutoff, activeMarks, maxActiveMark };
}
