import assert from 'node:assert/strict';
import test from 'node:test';
import { cardFingerprint } from './identity.ts';

const victini = {
  name: 'Victini',
  category: 'pokemon',
  hp: 80,
  stage: 'basic',
  evolvesFrom: null,
  trainerType: null,
  energyType: null,
  text: 'V-Force 120 If you have 4 or fewer Benched Pokémon, this attack does nothing.',
  attacks: '[{"name":"V-Force","cost":["Fire","Fire"],"damage":120}]',
  abilities: '[]',
};

test('impressões da mesma carta compartilham a identidade', () => {
  assert.equal(
    cardFingerprint(victini),
    cardFingerprint({ ...victini, name: 'victini ', text: `  ${victini.text}  ` }),
  );
});

test('cartas diferentes com o mesmo nome têm identidades diferentes', () => {
  const outro = {
    ...victini,
    text: 'Victory Cheer Attacks used by your Evolution {R} Pokémon do 10 more damage.',
    attacks: '[{"name":"Flare","cost":["Fire","Colorless"],"damage":30}]',
    abilities: '[{"name":"Victory Cheer","effect":"..."}]',
  };
  assert.notEqual(cardFingerprint(victini), cardFingerprint(outro));
});

test('diferença de HP, estágio ou nome também separa a identidade', () => {
  assert.notEqual(cardFingerprint(victini), cardFingerprint({ ...victini, hp: 70 }));
  assert.notEqual(cardFingerprint(victini), cardFingerprint({ ...victini, stage: 'stage1' }));
  assert.notEqual(cardFingerprint(victini), cardFingerprint({ ...victini, name: 'Victini ex' }));
});

test('treinador reimpresso (mesmo texto) mantém a identidade', () => {
  const ultraBall = {
    name: 'Ultra Ball',
    category: 'trainer',
    trainerType: 'item',
    text: 'You may play any number of Item cards during your turn.',
    attacks: null,
    abilities: null,
  };
  assert.equal(
    cardFingerprint(ultraBall),
    cardFingerprint({ ...ultraBall, text: 'You may play any number of Item cards during your turn.' }),
  );
});
