import type { CoachInput, ImprovementInput, PlaybookTone } from './types.ts';

const SYSTEM = `Você é um treinador experiente de Pokémon TCG, especialista no formato Standard.
Você escreve playbooks curtos e práticos para jogadores humanos, em português do Brasil.

Regras obrigatórias:
- Use SOMENTE as cartas listadas. Nunca invente cartas, ataques, habilidades ou números.
- Nunca descreva o efeito de uma carta cujo texto não esteja fornecido.
- Não atribua funções que a carta não tem: use apenas o texto e os papéis entre chaves.
- Um Pokémon Básico não possui linha de evolução: não sugira mexer em "linha de evolução"
  de Básicos.
- Não invente probabilidades: use apenas as estatísticas fornecidas.
- Se uma informação não estiver no deck, não a mencione.
- Seja específico: cite nomes de cartas do deck nas instruções.
- Em "matchups", use categorias genéricas (aggro/rápido, controle/lento, setup, combo) e
  NUNCA nomes de decks específicos que não estejam no deck analisado.
- Evite jargão sem explicar (ex.: "gust", "prize map").
- Responda APENAS com um objeto JSON válido, sem markdown.

Formato do JSON:
{
  "gameplan": "2 a 3 frases sobre o plano principal do deck",
  "turns": [{ "turn": 1, "goal": "o que fazer no turno 1" }],
  "mulligan": "quando manter ou devolver a mão inicial",
  "searchTargets": [{ "card": "carta de busca do deck", "get": ["o que buscar com ela"] }],
  "prizeMap": ["como mapear os 6 prêmios"],
  "strategy": { "ahead": "o que fazer quando está na frente", "behind": "o que fazer quando está atrás" },
  "matchups": [{ "archetype": "decks rápidos", "approach": "como jogar contra" }],
  "combos": [{ "name": "nome curto", "steps": ["passo 1", "passo 2"] }],
  "commonMistakes": ["erro comum 1"],
  "keyCards": [{ "name": "nome exato da carta do deck", "why": "por que é importante" }]
}`;

function toneInstruction(tone: PlaybookTone): string {
  if (tone === 'short') {
    return `Tom: CURTO.
- No máximo 1 frase por campo de texto.
- turns: exatamente 3. searchTargets: no máximo 3. combos: no máximo 2.
- prizeMap, commonMistakes e matchups: no máximo 3 itens cada.
- Sem explicações longas, sem repetição.`;
  }
  return `Tom: TÁTICO.
- Explique o "porquê" das escolhas, mas sem encher linguiça.
- turns: até 4. searchTargets: até 4. combos: até 3.
- prizeMap, commonMistakes e matchups: até 4 itens cada.`;
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function buildMessages(input: CoachInput): Array<{ role: 'system' | 'user'; content: string }> {  const { cards, summary, tone } = input;

  const cardLines = cards
    .map((card) => {
      const clean = card.text.replace(/\s+/g, ' ').trim().slice(0, 400);
      const stage = card.stage ? ` · ${card.stage}` : '';
      const flags = [card.isAceSpec ? 'ACE SPEC' : '', card.isTera ? 'Tera' : '']
        .filter(Boolean)
        .join(' · ');
      const flagsPart = flags ? ` (${flags})` : '';
      const text = clean ? ` — ${clean}` : ' — (texto não disponível; não descreva o efeito)';
      return `${card.qty}x ${card.name} [${card.category}${stage}]${flagsPart}${text}`;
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

${toneInstruction(tone)}

Gere o playbook em JSON.`;

  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: user },
  ];
}

const IMPROVE_SYSTEM = `Você ajusta decks competitivos de Pokémon TCG (Standard) para o meta atual.
Seu objetivo é deixar a lista mais competitiva com trocas concretas, sem mudar a identidade do deck.

Regras obrigatórias:
- Só sugira cartas que estejam na POOL fornecida (meta atual + deck). Nunca invente cartas.
- Cada troca remove e adiciona a MESMA quantidade (o deck continua com 60 cartas).
- Nunca remova mais cópias do que o deck tem.
- Preserve o plano principal do deck: não remova as cartas centrais do arquétipo.
- Cartas fora do arquétipo NÃO são automaticamente descartáveis: podem ser techs contra o
  meta local (ex.: disruption de mão, cura, counter de stadium).
- NUNCA reduza as funções disruption, gust, switch ou recovery para menos de 2 cópias.
  Se remover uma dessas cartas, a substituta precisa ter a mesma função.
- Nunca ultrapasse 4 cópias de uma carta (exceto energia básica), somando o que já
  está no deck.
- O deck pode ter no máximo 1 ACE SPEC. Se já houver uma, não sugira outra.
- Só sugira carta de busca se o deck tiver alvo válido: Buddy-Buddy Poffin exige Básico
  com até 70 HP; Nest Ball exige Básico; Rare Candy exige um Estágio 2 no deck.
- Rosa's Encouragement só funciona se o deck tiver um Pokémon de Estágio 2.
- Glass Trumpet só funciona se o deck tiver um Pokémon **Tera**.
- Poké Pad só busca Pokémon SEM Rule Box — inútil num deck só de Pokémon ex/V.
- Não remova energia básica de um tipo exigido pelos ataques do deck.
- Não reduza o total de energia do deck.
- Prefira reduzir cópias redundantes (4x de algo que o meta usa menos) a mexer em funções
  únicas do deck.
- As PREFERÊNCIAS DO JOGADOR têm prioridade sobre as sugestões do meta, desde que não
  violem as regras do jogo (ACE SPEC, legalidade, alvos de busca, funções mínimas).
- Nunca descreva o efeito de uma carta cujo texto não esteja fornecido.
- Não atribua funções que a carta não tem: use apenas o texto e os papéis entre chaves.
- Um Pokémon Básico não possui linha de evolução: não sugira mexer em "linha de evolução"
  de Básicos.
- Priorize o que o arquétipo de referência usa e falta na lista.
- Explique cada troca em 1 frase, citando o motivo (consistência, energia, matchup...).
- Responda APENAS com um objeto JSON válido, sem markdown.

Formato:
{
  "summary": "2 frases com o diagnóstico geral e o objetivo dos ajustes",
  "diagnosis": ["ponto objetivo 1", "ponto objetivo 2"],
  "swaps": [
    {
      "out": { "name": "carta do deck", "qty": 1 },
      "in": { "name": "carta da pool", "qty": 1 },
      "why": "motivo em 1 frase"
    }
  ],
  "notes": ["observação final 1"]
}`;

export function buildImprovementMessages(
  input: ImprovementInput,
): Array<{ role: 'system' | 'user'; content: string }> {
  const { cards, summary, meta, pool } = input;

  const cardLines = cards
    .map((card) => {
      const clean = card.text.replace(/\s+/g, ' ').trim().slice(0, 400);
      const roles = card.roles && card.roles.length > 0 ? ` {${card.roles.join(', ')}}` : '';
      const stage = card.stage ? ` · ${card.stage}` : '';
      const stats = [
        card.hp ? `HP ${card.hp}` : '',
        card.isAceSpec ? 'ACE SPEC' : '',
        card.isTera ? 'Tera' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const statsPart = stats ? ` (${stats})` : '';
      const text = clean ? ` — ${clean}` : ' — (texto não disponível; não descreva o efeito)';
      return `${card.qty}x ${card.name} [${card.category}${stage}]${roles}${statsPart}${text}`;
    })
    .join('\n');

  const archetype = meta
    ? meta.local
      ? `${meta.archetype.name} (arquétipo detectado no próprio deck; não está no top do meta atual)`
      : `${meta.archetype.name} (${(meta.archetype.share * 100).toFixed(1)}% do meta, aderência ${(meta.archetype.overlap * 100).toFixed(1)}%)`
    : 'sem correspondência clara com o meta';

  const missing = meta?.missing.map((card) => `${card.name} (${card.avgQty.toFixed(1)}x)`).join(', ') || '—';
  const extra = meta?.extra.map((card) => `${card.name} (${card.qty}x)`).join(', ') || '—';
  const top = meta?.top.map((item) => `${item.name} ${(item.share * 100).toFixed(1)}%`).join(', ') || '—';

  const user = `DECK ATUAL (60 cartas)
Pokémon: ${summary.pokemon} | Treinador: ${summary.trainer} | Energia: ${summary.energy}
Básicos: ${summary.basics} | Mão inicial com Básico: ${percent(summary.pOpeningBasic)}
Energia até o T2: ${percent(summary.pEnergyTurn2)}
Papéis por cópia: ${Object.entries(summary.roles)
    .map(([role, count]) => `${role}: ${count}`)
    .join(', ') || '—'}
Tipos de energia exigidos pelos ataques: ${input.neededEnergyTypes.join(', ') || '—'}
Lacunas: ${summary.gaps.join('; ') || 'nenhuma'}

CARTAS
${cardLines}

REFERÊNCIA DE META
Arquétipo mais próximo: ${archetype}
O arquétipo usa e falta no deck: ${missing}
O deck usa e o arquétipo não: ${extra}
Top do meta: ${top}

POOL PERMITIDA (${meta?.local ? 'apenas as cartas do seu deck' : 'cartas do arquétipo de referência + as do seu deck'}; use apenas estes nomes)
${pool
  .slice(0, 600)
  .map((card) => card.name)
  .join(', ')}

PREFERÊNCIAS DO JOGADOR (respeite, se não violar as regras do jogo)
${input.instructions.trim() || '—'}

Proponha de 2 a 6 trocas que deixem o deck mais competitivo. Gere o JSON.`;

  return [
    { role: 'system', content: IMPROVE_SYSTEM },
    { role: 'user', content: user },
  ];
}
