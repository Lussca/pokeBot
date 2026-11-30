import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDeckList, totalCards } from './decklist.ts';

const PTCGL = `Pokémon: 12
4 Charizard ex OBF 125
3 Charmander PAF 7
3 Pidgeot ex OBF 164
2 Pidgey MEW 16

Trainer: 36
4 Arven SVI 166
4 Rare Candy SVI 191
2 Boss's Orders PAL 172
4 Iono PAL 185
4 Ultra Ball SVI 196
4 Nest Ball SVI 181
4 Super Rod PAL 188
4 Switch SVI 194
4 Professor's Research SVI 189
2 Counter Catcher PAR 160

Energy: 12
8 Basic Fire Energy SVI 230
4 Basic Water Energy SVI 231

Total Cards: 60`;

test('lê lista no formato do PTCGL', () => {
  const list = parseDeckList(PTCGL);
  assert.equal(list.entries.length, 16);
  assert.equal(list.declaredTotal, 60);
  assert.equal(totalCards(list), 60);
  assert.deepEqual(list.warnings, []);

  const charizard = list.entries[0];
  assert.ok(charizard);
  assert.equal(charizard.qty, 4);
  assert.equal(charizard.name, 'Charizard ex');
  assert.equal(charizard.setCode, 'OBF');
  assert.equal(charizard.localId, '125');
  assert.equal(charizard.section, 'pokemon');
});

test('mantém a seção corrente para cada entrada', () => {
  const list = parseDeckList(PTCGL);
  const arven = list.entries.find((entry) => entry.name === 'Arven');
  const fire = list.entries.find((entry) => entry.name === 'Basic Fire Energy');
  assert.equal(arven?.section, 'trainer');
  assert.equal(fire?.section, 'energy');
});

test('aceita formato simples sem código de set', () => {
  const list = parseDeckList('4 Charizard ex\n2 Boss\'s Orders\n');
  assert.equal(list.entries.length, 2);
  assert.equal(list.entries[0]?.name, 'Charizard ex');
  assert.equal(list.entries[0]?.setCode, null);
  assert.equal(list.entries[1]?.name, "Boss's Orders");
});

test('ignora comentários, linhas vazias e registra linhas inválidas', () => {
  const list = parseDeckList('# meu deck\n\n4 Arven SVI 166\nlixo aqui\n');
  assert.equal(list.entries.length, 1);
  assert.equal(list.warnings.length, 1);
});

test('cabeçalho com acento e sem total', () => {
  const list = parseDeckList('Pokémon: 0\n4 Pidgey MEW 16\n');
  assert.equal(list.declaredTotal, null);
  assert.equal(list.entries[0]?.section, 'pokemon');
});

test('lista vazia gera aviso', () => {
  const list = parseDeckList('   ');
  assert.equal(list.entries.length, 0);
  assert.equal(list.warnings.length, 1);
});
