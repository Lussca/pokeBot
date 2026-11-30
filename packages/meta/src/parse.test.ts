import assert from 'node:assert/strict';
import test from 'node:test';
import { parseArchetypeCards, parseMetaTable } from './parse.ts';

const META = `
| # |  | Deck | Points | Share |
| --- | --- | --- | --- | --- |
| 1 | ![Image 1: dragapult](https://r2.limitlesstcg.net/pokemon/gen9/dragapult.png) | [Dragapult ex](https://limitlesstcg.com/decks/284) | 1063 | 35.65% |
| 2 | ![Image 2](https://x/y.png) | [Basic Box](https://limitlesstcg.com/decks/339) | 347 | 11.64% |
| 2 | ![Image 3](https://x/y.png) | [Basic Box](https://limitlesstcg.com/decks/339) | 347 | 11.64% |
`;

test('lê a tabela de arquétipos e ignora duplicatas', () => {
  const rows = parseMetaTable(META);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { rank: 1, name: 'Dragapult ex', id: 284, points: 1063, share: 0.3565 });
  assert.equal(rows[1]?.name, 'Basic Box');
});

const CARDS = `## Average card counts

Pokémon (19.61)

[4.00 Dreepy![Image 6: TWM](https://s3/x.png)](https://limitlesstcg.com/cards/TWM/128)

Trainer (32.04)

[4.00 Lillie's Determination](https://limitlesstcg.com/cards/MEG/119)

[3.00 Boss's Orders](https://limitlesstcg.com/cards/MEG/114)

[1.50 Boss's Orders](https://limitlesstcg.com/cards/ASC/183)

Energy (8.35)

[3.01 Fire Energy](https://limitlesstcg.com/cards/MEE/10)

## Próxima seção
[9.00 Ignorar](https://limitlesstcg.com/cards/XXX/1)
`;

test('lê as médias de cartas e soma impressões do mesmo nome', () => {
  const cards = parseArchetypeCards(CARDS);
  const boss = cards.find((card) => card.name === "Boss's Orders");
  assert.ok(boss);
  assert.equal(boss.avgQty, 4.5);
  assert.equal(cards.find((card) => card.name === 'Dreepy')?.setCode, 'TWM');
  assert.equal(cards.find((card) => card.name === 'Fire Energy')?.avgQty, 3.01);
  // não deve pegar a seção seguinte
  assert.equal(cards.some((card) => card.name === 'Ignorar'), false);
});

test('página sem a seção retorna vazio', () => {
  assert.deepEqual(parseArchetypeCards('nada aqui'), []);
});
