import type { CoachInput } from './types.ts';

const SYSTEM = `Você é um treinador experiente de Pokémon TCG, especialista no formato Standard.
Você escreve playbooks curtos e práticos para jogadores humanos, em português do Brasil.

Regras obrigatórias:
- Use SOMENTE as cartas listadas. Nunca invente cartas, ataques, habilidades ou números.
- Não invente probabilidades: use apenas as estatísticas fornecidas.
- Se uma informação não estiver no deck, não a mencione.
- Seja específico: cite nomes de cartas do deck nas instruções.
- Evite jargão sem explicar (ex.: "gust", "prize map").
- Responda APENAS com um objeto JSON válido, sem markdown.

Formato do JSON:
{
  "gameplan": "2 a 3 frases sobre o plano principal do deck",
  "turns": [{ "turn": 1, "goal": "o que fazer no turno 1" }],
  "mulligan": "quando manter ou devolver a mão inicial",
  "prizeMap": ["como mapear os 6 prêmios"],
  "combos": [{ "name": "nome curto", "steps": ["passo 1", "passo 2"] }],
  "commonMistakes": ["erro comum 1"],
  "keyCards": [{ "name": "nome exato da carta do deck", "why": "por que é importante" }]
}`;

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function buildMessages(input: CoachInput): Array<{ role: 'system' | 'user'; content: string }> {
  const { cards, summary } = input;

  const cardLines = cards
    .map((card) => {
      const text = card.text.replace(/\s+/g, ' ').trim().slice(0, 320);
      return `${card.qty}x ${card.name} [${card.category}]${text ? ` — ${text}` : ''}`;
    })
    .join('\n');

  const evolution = summary.evolution
    .map((line) => line.chain.map((step) => `${step.name} ${step.qty}x`).join(' -> '))
    .join(' | ');

  const roles = Object.entries(summary.roles)
    .sort((a, b) => b[1] - a[1])
    .map(([role, count]) => `${role}: ${count}`)
    .join(', ');

  const user = `DECK (60 cartas)
Pokémon: ${summary.pokemon} | Treinador: ${summary.trainer} | Energia: ${summary.energy}
Básicos: ${summary.basics} | Mão inicial com Básico: ${percent(summary.pOpeningBasic)}
Energia até o T2: ${percent(summary.pEnergyTurn2)}
Papéis por cópia: ${roles || '—'}
Lacunas detectadas: ${summary.gaps.join('; ') || 'nenhuma'}
Linhas de evolução: ${evolution || '—'}

CARTAS
${cardLines}

Gere o playbook em JSON.`;

  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: user },
  ];
}
