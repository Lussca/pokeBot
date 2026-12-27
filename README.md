# DeckForge

Ferramenta para jogador de Pokémon TCG (Standard): análise de lista, montagem de deck,
explicação de jogadas e copiloto de decisões.

Plano completo: `C:\Users\8154\.opencode\plan\pokebot.md`.

## Estado atual

**Fase 0 — base de cartas** (concluída)

- Ingestão da TCGdex v2: legalidade, marca de regulação, textos, ataques/habilidades e
  preços (Cardmarket em EUR, TCGplayer em USD).
- 21.432 cartas do TCG (Pocket excluído, todos os sets), 3.707 Standard,
  43.356 linhas de preço, 14.189 nomes em pt-BR.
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
- Análise em tempo real (debounce de 300 ms) com painel de consistência e preço.
- Import/export no formato do PTCGL e persistência em `localStorage`.

**Fase 3 — meta (Limitless)** (concluída)

- `npm run meta` baixa os **20 arquétipos** do topo e a média de cópias por carta de cada um.
- A rede local bloqueia `limitlesstcg.com` (Kaspersky), então a coleta passa pelo leitor
  público `r.jina.ai` (configurável). Cache em disco de 1h.
- O deck é comparado com cada arquétipo (aderência = cópias em comum / média do arquétipo)
  e o painel mostra o arquétipo mais próximo, o share do meta e as **cartas que o
  arquétipo usa e você não**.
- Snapshot com data visível; dados ficam no mesmo SQLite (`meta_archetypes`, `meta_snapshots`).

**Fase 4 — copiloto (Gemini)** (concluída)

- Botão **Playbook** (habilitado com 60 cartas) gera: gameplan, sequência de turnos,
  mulligan, **o que buscar** (busca → alvos), mapa de prêmios, **plano A/B** (na frente /
  atrás), **matchups genéricos**, combos, cartas-chave e erros comuns.
- **Tons**: `Curto` (respostas de 1 frase, listas menores) e `Tático` (detalhado).
  Botões de **regenerar** (ignora o cache) e **copiar** o playbook em texto.
- Prompt *grounded*: as 60 cartas com textos reais + estatísticas do relatório.
  Nomes inventados são descartados (`keyCards` e `searchTargets` validados contra o deck).
- Resposta em JSON + validação + cache por hash do deck **e do tom** (12h).
- **Otimizar**: compara com o meta e propõe **trocas concretas** (sai X, entra Y) com
  justificativa. A pool de sugestões é restrita ao **arquétipo de referência + seu deck**
  (evita techs aleatórias de outros arquétipos), com regenerar, copiar e aplicar.
- **Instruções do jogador**: campo de texto no modal (ex.: "não troque Judge") que a IA
  deve respeitar; fica salvo no navegador e entra no cache por deck + instruções.
- Cada troca mostra o **texto oficial** da carta que entra e a função detectada, para
  conferência (a IA já alucinou efeitos; isso deixa a checagem na sua mão).
- **Guarda de papéis**: nenhuma troca pode derrubar `disruption`, `gust`, `switch` ou
  `recovery` abaixo de 2 cópias; as trocas bloqueadas são informadas nas observações.
- **Regras duras**: no máximo **1 ACE SPEC** e **4 cópias por nome** (energia básica
  isenta); cartas de busca exigem alvo válido (Buddy-Buddy Poffin só com Básico de até
  70 HP; Poké Pad só com Pokémon **sem Rule Box**; Rare Candy exige Estágio 2); Rosa's
  Encouragement exige Estágio 2; Glass Trumpet exige Pokémon **Tera**; e **energia básica
  de tipo usado pelos ataques** não pode ser removida.
- **Resiliência**: parser tolera cerca markdown/texto ao redor e, se a resposta vier
  incompleta (truncada), refaz a chamada com o dobro de tokens antes de falhar.
- Sem chave configurada, a UI explica exatamente como configurar.

Próximo: Fase 3 (meta via Limitless) e Fase 5 (overlay, depende do PC de jogo).

## Como rodar

Requisitos: Node.js 24+ (executa TypeScript nativamente).

```bash
npm install
npm run ingest      # ~21 mil cartas, todos os sets e nomes PT (~30 min)
npm run meta        # baixa o meta do Limitless (via relay) — ~2 min
npm run dev         # http://localhost:3000
```

CLI e verificações:

```bash
npm run stats
npm run deck -- packages/analysis/fixtures/dragapult.txt
npm run deck -- minha-lista.txt --json
npm test            # 117 testes
npm run typecheck
npm run build
```

### Atualizar/completar o catálogo com o PokéWallet (opcional)

O TCGdex continua sendo a base e o fallback. Com uma chave grátis do PokéWallet
(1.000 requisições/dia), dá para atualizar preços, completar textos e adicionar cartas
que faltam no TCGdex:

```bash
npm run sync -- --sets=3            # dry-run: mostra o que mudaria (não grava)
npm run sync -- --sets=3 --apply    # grava (uma transação por set)
npm run sync -- --set=ASC,MEG --apply
```

- A chave fica em `apps/web/.env.local`: `POKEWALLET_API_KEY=pk_live_...`
  (o comando `sync` lê esse arquivo automaticamente).
- Quando a chave não existe, o limite acaba (429) ou chega na reserva
  (`--reserve=10`), o sync **para** e o banco TCGdex segue intacto e em uso.
- O endpoint de sets do PokéWallet **não retorna preços** (só o `/cards/:id`, uma
  requisição por carta); por isso o sync mantém os preços do TCGdex e usa o
  PokéWallet para cobertura e textos.
- Por padrão só entram sets **em inglês** e sem nome especial (Extended Art, Prize
  Pack, Gem Pack). Use `--all-languages` / `--include-special` para incluir.
- Códigos duplicados (ex.: `30C` do set principal e da Classic Collection) usam o
  set que já existe na base, para não misturar numerações.
- O relatório fica em `packages/cards/data/pokewallet-report.json`.
- Cartas que faltam entram com id `pw-<hash>`; as existentes mantêm id e nome PT e
  recebem os preços/textos ausentes. A legalidade Standard é recalculada no fim.

Variáveis de ambiente:

| Variável | Padrão | Descrição |
|---|---|---|
| `INGEST_SINCE` | `1990-01-01` | Início da janela de sets (todos por padrão) |
| `POKEBOT_DB` | `packages/cards/data/pokebot.db` | Caminho do SQLite |
| `POKEBOT_CACHE` | `packages/cards/.cache` | Cache HTTP em disco |
| `TCGDEX_CONCURRENCY` | `12` | Requisições paralelas |
| `TCGDEX_BASE` | `https://api.tcgdex.net/v2/en` | Base da API (permite trocar idioma) |
| `POKEWALLET_API_KEY` | — | Chave grátis do PokéWallet (opcional; usada pelo `npm run sync`) |
| `POKEWALLET_BASE` | `https://api.pokewallet.io` | Base da API PokéWallet |
| `GEMINI_API_KEY` | — | Chave do Gemini (obrigatória para a IA) |
| `AI_PASSWORD` | — | Senha que libera a IA, 12+ caracteres (obrigatória na web) |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Modelo do copiloto |
| `META_RELAY` | `https://r.jina.ai/` | Leitor usado para acessar o Limitless |
| `META_BASE` | `https://limitlesstcg.com` | Site de origem do meta |
| `META_TOP` | `20` | Quantos arquétipos baixar |
| `META_FORCE` | `0` | `1` ignora o cache da coleta |

Copiloto: copie `apps/web/.env.example` para `apps/web/.env.local` e preencha
`GEMINI_API_KEY` (https://aistudio.google.com/api-keys → Create API key). Reinicie o servidor.

## Deploy grátis (Vercel)

1. No computador que tem o banco, gere a cópia para a web e envie para o GitHub:

   ```bash
   npm run deploy-db
   git add apps/web/data/pokebot.db
   git commit -m "Banco de cartas para o deploy"
   git push
   ```

2. Na [Vercel](https://vercel.com), importe o repositório com **Root Directory** = `apps/web`.
3. Em *Environment Variables*, configure `GEMINI_API_KEY` e `AI_PASSWORD`.
4. Deploy. Para atualizar cartas ou meta, repita o passo 1.

Todo mundo usa a busca, o builder e a análise. O **playbook** e o **otimizar** pedem a senha,
conferida no servidor: a chave nunca vai para o navegador. Trocar `AI_PASSWORD` e refazer o
deploy derruba os acessos antigos.

## Estrutura

```
apps/
└─ web/         builder (Next 16, App Router)
   ├─ app/       page, layout, api/cards, api/analyze, api/printings, api/coach, api/improve
   ├─ components  SearchPanel, DeckPanel, AnalysisPanel, DeckIoModal, PrintingPicker, PlaybookModal, ImprovementModal, Builder
   └─ lib/        db (SQLite), client (fetch), export (PTCGL), types

packages/
├─ cards/       ingestão, normalização, papéis e relatório da base
│  └─ src/      types · tcgdex · normalize · roles · db · ingest · stats
├─ rules/       regras puras (sem DB/UI)
│  └─ src/      decklist (parser) · legality · probability
├─ analysis/    lista -> DeckReport
│  └─ src/      store · resolve · report · format · meta · cli
├─ meta/        coleta do meta no Limitless
│  └─ src/      relay (r.jina.ai) · parse · ingest
└─ ai/          copiloto Gemini
   └─ src/      prompt (grounding) · gemini (API) · cache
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
- **Nomes em pt-BR**: importados das listas PT do TCGdex (`name_pt`). Busca, resolução de
  listas e seletor de impressão aceitam inglês e português (ex.: Night Stretcher = Maca Noturna).
- **Textos faltantes**: a TCGdex às vezes não traz o efeito (ex.: Legendary Pyroduct).
  `packages/cards/src/overrides.ts` corrige esses casos na ingestão, e cartas sem texto
  são marcadas para a IA não inventar efeitos.
- **Legalidade inferida**: a TCGdex demora a marcar sets recém-lançados. A legalidade
  Standard é derivada por três critérios: flag da fonte; marca de regulação ativa
  (hoje H/I/J); e data de lançamento para expansões principais **sem marca**
  (ex.: Delta Reign `me06`, 06/11/2026). O relatório avisa quando a legalidade foi
  inferida. Sets promocionais/coleções não entram pela regra de data.
- **Legalidade por carta, não por impressão**: uma carta é legal se uma impressão da
  **mesma carta** (mesmo nome **e mesmo efeito/ataques**) tiver marca válida (H/I/J).
  Assim, o `Judge SVI 176` (marca G) é jogável porque existe a reimpressão `POR 076`
  (marca J). O seletor de impressão mostra `Standard`, `reimpressão` ou `fora` em cada
  edição, e a busca "Somente Standard" inclui todas as impressões de uma carta legal.
- **Mesmo nome ≠ mesma carta**: Pokémon diferentes que compartilham o nome (ex.: os
  vários `Victini`, com ataques diferentes) são identidades separadas. Em treinadores,
  variação de redação por errata continua sendo a mesma carta (ex.: `Boss's Orders` antigo
  = atual), mas efeitos realmente diferentes são cartas distintas (ex.: `Potion` que cura
  20 vs 30). O seletor mostra as reimpressões juntas e as demais em "outras cartas
  chamadas …", sem selo de `reimpressão`.
- ACE SPEC e Radiant são detectados pela `rarity` (`ACE SPEC Rare`, `Radiant Rare`),
  agregando por nome — reprints herdam a regra.
- Preço do deck usa a **variante mais barata por fonte** (EUR e USD separados).
- Energia básica é sempre Standard e sem limite de cópias; não entra em "sem preço".
- Imagens vêm de `assets.tcgdex.net`; quando a arte falta na base, o app tenta o
  CDN do `images.pokemontcg.io` (`setId`/número) e, se não existir, mostra um
  placeholder. O banco é lido somente para leitura em tempo de execução.
- Anomalia conhecida: a TCGdex marca `Reversal Energy` (PAR 266, marca G) como Standard,
  fora do padrão das demais cartas G.
- O meta vem do Limitless através do `r.jina.ai`, porque a rede local (Kaspersky) bloqueia
  o domínio. É coleta manual/agendada — rode `npm run meta` para atualizar o snapshot.

## Fonte de dados

[TCGdex](https://tcgdex.dev) — base aberta (cartas, nomes PT, textos e preços).
[PokéWallet](https://pokewallet.io) — fonte opcional para completar/atualizar o catálogo
(cartas, preços e imagens), com fallback automático para o TCGdex quando o limite acaba.
Imagens de reserva vêm do CDN público do [pokemontcg.io](https://pokemontcg.io).
Uso local e pessoal; imagens e textos pertencem aos detentores dos direitos.
