# PokeBot

Ferramenta para jogador de Pokémon TCG (Standard): análise de lista, montagem de deck,
explicação de jogadas e copiloto de decisões.

Plano completo: `C:\Users\8154\.opencode\plan\pokebot.md`.

## Estado atual

**Fase 0 — base de cartas** (concluída)

- Ingestão da TCGdex v2: legalidade, marca de regulação, textos, ataques/habilidades e
  preços (Cardmarket em EUR, TCGplayer em USD).
- 5.397 cartas do TCG (Pocket excluído), 3.437 Standard, 15.328 linhas de preço.
- SQLite local via `node:sqlite` (sem dependência nativa).
- Detecção de papéis de carta por heurística de texto.

**Fase 1 — validador e análise** (concluída)

- Parser do formato de lista do Pokémon TCG Live (com fallback para lista simples).
- Validação: 60 cartas, limite de 4 por nome (energia básica isenta), ACE SPEC,
  Radiant, Prism Star, Pokémon Básico e legalidade Standard.
- Probabilidades por hipergeométrica (mão inicial, mulligans, energia, carta-chave).
- Relatório: legalidade, consistência, papéis, linhas de evolução e preço do deck.

**Fase 2 — builder web** (concluída)

- Next 16 + React 19 + Tailwind 4 em `apps/web`.
- Busca com filtros (categoria, estágio, tipo de treinador, Standard), grid com imagens.
- Deck com contadores, preço por carta, limites visuais e remoção rápida.
- **Seletor de impressão**: escolha a edição (set, marca, preço) na busca ou clicando
  no código da carta dentro do deck.
- **Corrigir impressões**: quando uma carta está fora do Standard mas tem outra
  impressão legal, um botão aplica a troca em todas de uma vez.
- Análise em tempo real (debounce de 300 ms) com painel de consistência e preço.
- Import/export no formato do PTCGL e persistência em `localStorage`.

Próximo: Fase 3 (meta via Limitless) ou Fase 4 (copiloto DeepSeek).

## Como rodar

Requisitos: Node.js 24+ (executa TypeScript nativamente).

```bash
npm install
npm run ingest      # pare o `npm run dev` antes: o SQLite fica aberto pelo servidor
npm run dev         # http://localhost:3000
```

CLI e verificações:

```bash
npm run stats
npm run deck -- packages/analysis/fixtures/dragapult.txt
npm run deck -- minha-lista.txt --json
npm test            # 54 testes
npm run typecheck
npm run build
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
apps/
└─ web/         builder (Next 16, App Router)
   ├─ app/       page, layout, api/cards, api/analyze, api/printings
   ├─ components  SearchPanel, DeckPanel, AnalysisPanel, DeckIoModal, PrintingPicker, Builder
   └─ lib/        db (SQLite), client (fetch), export (PTCGL), types

packages/
├─ cards/       ingestão, normalização, papéis e relatório da base
│  └─ src/      types · tcgdex · normalize · roles · db · ingest · stats
├─ rules/       regras puras (sem DB/UI)
│  └─ src/      decklist (parser) · legality · probability
└─ analysis/    lista -> DeckReport
   └─ src/      store · resolve · report · format · cli
```

## Decisões de implementação

Diferente do plano original em alguns pontos, por pragmatismo:

1. **npm workspaces em vez de pnpm** — `pnpm` não está instalado nesta máquina e o npm
   já resolve workspaces.
2. **`node:sqlite` em vez de Drizzle** — zero dependência nativa (nada de
   `better-sqlite3` compilado no Windows). O schema é SQL puro em `cards/src/db.ts`.
3. **Next 16 em vez de 15** — o 15 empacota um `postcss` com advisory conhecido;
   o 16 corrige (audit limpo). Turbopack lida bem com `transpilePackages`.

TypeScript roda direto no Node 24 nos pacotes; o app Next compila com SWC/Turbopack.

## Notas sobre os dados

- Sets do **Pokémon TCG Pocket** (`serie.id = tcgp`) são descartados na ingestão.
- **Legalidade inferida**: a TCGdex demora a marcar sets recém-lançados. A legalidade
  Standard é derivada por três critérios: flag da fonte; marca de regulação ativa
  (hoje H/I/J); e data de lançamento para expansões principais **sem marca**
  (ex.: Delta Reign `me06`, 06/11/2026). O relatório avisa quando a legalidade foi
  inferida. Sets promocionais/coleções não entram pela regra de data.
- **A marca manda**: um set legal pode conter reprint com marca antiga. Ex.: o `Judge`
  de Destined Rivals (`DRI 167/222`) tem marca G e não é Standard, embora o set seja.
- Cartas fora do formato cujo nome tem outra impressão legal recebem sugestão de troca,
  priorizando a marca mais recente (ex.: `Judge SVI 176 → usar POR 076`).
- ACE SPEC e Radiant são detectados pela `rarity` (`ACE SPEC Rare`, `Radiant Rare`),
  agregando por nome — reprints herdam a regra.
- Preço do deck usa a **variante mais barata por fonte** (EUR e USD separados).
- Energia básica é sempre Standard e sem limite de cópias; não entra em "sem preço".
- Imagens vêm de `assets.tcgdex.net` (precisam de internet); o banco é lido somente
  para leitura em tempo de execução.
- Anomalia conhecida: a TCGdex marca `Reversal Energy` (PAR 266, marca G) como Standard,
  fora do padrão das demais cartas G.

## Fonte de dados

[TCGdex](https://tcgdex.dev) — API aberta. Preços agregados de Cardmarket e TCGplayer.
Uso local e pessoal; imagens e textos pertencem aos detentores dos direitos.
