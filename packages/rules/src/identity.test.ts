import assert from 'node:assert/strict';
import test from 'node:test';
import { cardFingerprint, clusterCardIdentities } from './identity.ts';

const victini = {
  name: 'Victini',
  category: 'pokemon',
  hp: 80,
  stage: 'basic',
  evolvesFrom: null,
  trainerType: null,
  energyType: null,
  text: 'V-Force 120 If you have 4 or fewer Benched PokÃ©mon, this attack does nothing.',
  attacks: '[{"name":"V-Force","cost":["Fire","Fire"],"damage":120}]',
  abilities: '[]',
};

test('impressÃµes da mesma carta compartilham a identidade', () => {
  assert.equal(
    cardFingerprint(victini),
    cardFingerprint({ ...victini, name: 'victini ', text: `  ${victini.text}  ` }),
  );
});

test('cartas diferentes com o mesmo nome tÃªm identidades diferentes', () => {
  const outro = {
    ...victini,
    text: 'Victory Cheer Attacks used by your Evolution {R} PokÃ©mon do 10 more damage.',
    attacks: '[{"name":"Flare","cost":["Fire","Colorless"],"damage":30}]',
    abilities: '[{"name":"Victory Cheer","effect":"..."}]',
  };
  assert.notEqual(cardFingerprint(victini), cardFingerprint(outro));
});

test('diferenÃ§a de HP, estÃ¡gio ou nome tambÃ©m separa a identidade', () => {
  assert.notEqual(cardFingerprint(victini), cardFingerprint({ ...victini, hp: 70 }));
  assert.notEqual(cardFingerprint(victini), cardFingerprint({ ...victini, stage: 'stage1' }));
  assert.notEqual(cardFingerprint(victini), cardFingerprint({ ...victini, name: 'Victini ex' }));
});

test('treinador reimpresso (mesmo texto) mantÃ©m a identidade', () => {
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

test('errata de treinador continua sendo a mesma carta', () => {
  const clusters = clusterCardIdentities([
    {
      id: 'boss-old',
      name: "Boss's Orders",
      category: 'trainer',
      trainerType: 'supporter',
      text: "Switch 1 of your opponent's Benched PokÃ©mon with their Active PokÃ©mon.",
    },
    {
      id: 'boss-new',
      name: "Boss's Orders",
      category: 'trainer',
      trainerType: 'supporter',
      text: "Switch in 1 of your opponent's Benched PokÃ©mon to the Active Spot.",
    },
  ]);
  assert.equal(clusters.get('boss-old'), clusters.get('boss-new'));
});

test('treinador com efeito realmente diferente nÃ£o agrupa', () => {
  const clusters = clusterCardIdentities([
    {
      id: 'potion-old',
      name: 'Potion',
      category: 'trainer',
      trainerType: 'item',
      text: 'Remove up to 2 damage counters from 1 of your PokÃ©mon.',
    },
    {
      id: 'potion-new',
      name: 'Potion',
      category: 'trainer',
      trainerType: 'item',
      text: 'Heal 30 damage from 1 of your PokÃ©mon.',
    },
  ]);
  assert.notEqual(clusters.get('potion-old'), clusters.get('potion-new'));
});

test('Victini com ataques diferentes fica em grupos diferentes', () => {
  const clusters = clusterCardIdentities([
    {
      id: 'victini-vforce',
      name: 'Victini',
      category: 'pokemon',
      hp: 80,
      stage: 'basic',
      text: 'V-Force 120 If you have 4 or fewer Benched PokÃ©mon, this attack does nothing.',
    },
    {
      id: 'victini-cheer',
      name: 'Victini',
      category: 'pokemon',
      hp: 70,
      stage: 'basic',
      text: 'Victory Cheer Attacks used by your Evolution {R} PokÃ©mon do 10 more damage.',
    },
  ]);
  assert.notEqual(clusters.get('victini-vforce'), clusters.get('victini-cheer'));
});

