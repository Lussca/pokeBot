# PokeBot

Ferramenta para jogador de Pokémon TCG (Standard): análise de lista, montagem de deck,
explicação de jogadas e copiloto de decisões.

Plano completo: `C:\Users\8154\.opencode\plan\pokebot.md`.

## Estado atual

**Fase 0 — base de cartas** (concluída)

- Ingestão da TCGdex v2: legalidade, marca de regulação, textos, ataques/habilidades e
  preços (Cardmarket em EUR, TCGplayer em USD).
- 5.397 cartas do TCG (Pocket excluído), 3.295 Standard, 15.328 linhas de preço.
- SQLite local via `node:sqlite` (sem dependência nativa).
- Detecção de papéis de carta por heurística de texto.

**Fase 1 — validador e análise** (núcleo pronto)

- Parser do formato de lista do Pokémon TCG Live (com fallback para lista simples).
- Validação: 60 cartas, limite de 4 por nome (energia básica isenta), ACE SPEC,
  Radiant, Prism Star, Pokémon Básico e legalidade Standard.
- Probabilidades por hipergeométrica (mão inicial, mulligans, energia, carta-chave).
- Relatório: legalidade, consistência, papéis, linhas de evolução e preço do deck.

Próximo: importação no app web (Fase 2) e ajustes do relatório/aprendizado de meta.

## Como rodar

Requisitos: Node.js 24+ (executa TypeScript nativamente).

```bash
npm install
npm run ingest                                   # baixa e grava a base (cache em packages/cards/.cache)
npm run stats                                    # relatório de sanidade da base
npm run deck -- packages/analysis/fixtures/dragapult.txt
npm run deck -- minha-lista.txt --json           # saída estruturada
npm run deck -- - < lista.txt                    # lê da entrada padrão
npm test                                         # 33 testes
npm run typecheck
```

Exemplo de saída:

```
LEGALIDADE: ✔ válida

CONSISTÊNCIA
  Básicos: 6  →  mão inicial com Básico: 54,1%  (mulligans esperados: 0,85)
  Energia: 12  →  pelo menos 1 até o T2: 88,7%
  Dragapult ex (3x)  →  até o T3: 42,7%

PAPÉIS
  attacker 16 · search 14 · draw 4 · gust 2 · recovery 4 · switch 2

PREÇO
  EUR € 13,09   ·   USD US$ 21,39
```

Variáveis de ambiente:

| Variável | Padrão | Descrição |
|---|---|---|
| `INGEST_SINCE` | `2023-01-01` | Início da janela de sets |
| `POKEBOT_DB` | `packages/cards/data/pokebot.db` | Caminho do SQLite |
| `POKEBOT_CACHE` | `packages/cards/.cache` | Cache HTTP em disco |
| `TCGDEX_CONCURRENCY` | `12` | Requisições paralelas |
| `TCGDEX_BASE` | `https://api.tcgdex.net/v2/en` | Base da API (permite trocar idioma) |

## Estrutura

```
packages/
├─ cards/       ingestão, normalização, papéis e relatório da base
│  └─ src/      types · tcgdex · normalize · roles · db · ingest · stats
├─ rules/       regras puras (sem DB/UI)
│  └─ src/      decklist (parser) · legality · probability
└─ analysis/    lista -> DeckReport
   └─ src/      store · resolve · report · format · cli
```

## Decisões de implementação

Diferente do plano original em dois pontos, por pragmatismo:

1. **npm workspaces em vez de pnpm** — `pnpm` não está instalado nesta máquina e o npm
   já resolve workspaces. Turborepo pode entrar quando houver build de app.
2. **`node:sqlite` em vez de Drizzle** — zero dependência nativa (nada de
   `better-sqlite3` compilado no Windows). O schema é SQL puro em `cards/src/db.ts`.

TypeScript roda direto no Node 24 (type stripping), sem build step.

## Notas sobre os dados

- Sets do **Pokémon TCG Pocket** (`serie.id = tcgp`) são descartados na ingestão.
- ACE SPEC e Radiant são detectados pela `rarity` (`ACE SPEC Rare`, `Radiant Rare`),
  agregando por nome — reprints herdam a regra.
- Preço do deck usa a **variante mais barata por fonte** (EUR e USD separados).
- Energia básica é sempre Standard e sem limite de cópias; não entra em "sem preço".
- Anomalia conhecida: a TCGdex marca `Reversal Energy` (PAR 266, marca G) como Standard,
  fora do padrão das demais cartas G.

## Fonte de dados

[TCGdex](https://tcgdex.dev) — API aberta. Preços agregados de Cardmarket e TCGplayer.
Uso local e pessoal; imagens e textos pertencem aos detentores dos direitos.
