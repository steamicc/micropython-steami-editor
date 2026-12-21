import assert from 'node:assert/strict';
import test from 'node:test';
import { cibleInitiale, cibleSuivante } from './cible.mjs';

const TOUT = { simulateur: true, carte: true };
const suivre = (possibles, ...evenements) =>
  evenements.reduce(cibleSuivante, cibleInitiale(possibles)).cible;
const BRANCHEE = { type: 'branchee' };
const choisir = (cible) => ({ type: 'choisie', cible });

test('the simulator at first, the board once it is connected', () => {
  assert.equal(suivre(TOUT), 'simulateur');
  assert.equal(suivre(TOUT, BRANCHEE), 'carte');
});

test('a page opened with its board already connected aims at it', () => {
  assert.equal(cibleInitiale(TOUT, true).cible, 'carte');
});

// Unplugged or « Déconnecter »: no event, the board stays the target and « Essayer » asks
// for one. Going back to the simulator by itself would run the next program there unnoticed.
test('a choice of the student holds until the next connection', () => {
  assert.equal(suivre(TOUT, choisir('carte')), 'carte');
  assert.equal(suivre(TOUT, BRANCHEE, choisir('simulateur')), 'simulateur');
  assert.equal(suivre(TOUT, BRANCHEE, choisir('simulateur'), BRANCHEE), 'carte');
});

test('without WebUSB, the simulator only', () => {
  const sansCarte = { simulateur: true, carte: false };
  assert.equal(suivre(sansCarte), 'simulateur');
  assert.equal(suivre(sansCarte, choisir('carte')), 'simulateur');
});

test('without the simulator, the board only, connected or not', () => {
  const sansSimulateur = { simulateur: false, carte: true };
  assert.equal(suivre(sansSimulateur), 'carte');
  assert.equal(suivre(sansSimulateur, choisir('simulateur')), 'carte');
});

test('nothing changes: the same state', () => {
  const etat = cibleInitiale(TOUT);
  assert.equal(cibleSuivante(etat, choisir('carte')).cible, 'carte');
  assert.equal(cibleSuivante(etat, choisir('simulateur')), etat);
  const carte = cibleSuivante(etat, BRANCHEE);
  assert.equal(cibleSuivante(carte, BRANCHEE), carte);
  assert.equal(
    cibleSuivante(cibleInitiale({ simulateur: true, carte: false }), choisir('carte')).cible,
    'simulateur',
  );
});

test('an unknown event is an error', () => {
  assert.throws(() => cibleSuivante(cibleInitiale(TOUT), { type: 'debranchee' }), RangeError);
});
