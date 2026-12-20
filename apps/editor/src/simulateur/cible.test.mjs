import assert from 'node:assert/strict';
import test from 'node:test';
import { cibleInitiale, cibleSuivante } from './cible.mjs';

const TOUT = { simulateur: true, carte: true };
const suivre = (possibles, ...evenements) =>
  evenements.reduce(cibleSuivante, cibleInitiale(possibles)).cible;
const BRANCHEE = { type: 'branchee' };
const DEBRANCHEE = { type: 'debranchee' };
const choisir = (cible) => ({ type: 'choisie', cible });

test('the simulator at first, the board once it is connected, the simulator after', () => {
  assert.equal(suivre(TOUT), 'simulateur');
  assert.equal(suivre(TOUT, BRANCHEE), 'carte');
  assert.equal(suivre(TOUT, BRANCHEE, DEBRANCHEE), 'simulateur');
  assert.equal(suivre(TOUT, BRANCHEE, DEBRANCHEE, BRANCHEE), 'carte');
});

test('a page opened with its board already connected aims at it', () => {
  assert.equal(cibleInitiale(TOUT, true).cible, 'carte');
});

test('a choice of the student holds until the next connection', () => {
  assert.equal(suivre(TOUT, choisir('carte')), 'carte');
  assert.equal(suivre(TOUT, BRANCHEE, choisir('simulateur')), 'simulateur');
  assert.equal(suivre(TOUT, BRANCHEE, choisir('simulateur'), DEBRANCHEE), 'simulateur');
  assert.equal(suivre(TOUT, BRANCHEE, choisir('simulateur'), DEBRANCHEE, BRANCHEE), 'carte');
  assert.equal(suivre(TOUT, BRANCHEE, choisir('carte'), DEBRANCHEE), 'carte');
  // The connection ended the choice.
  assert.equal(suivre(TOUT, choisir('carte'), BRANCHEE, DEBRANCHEE), 'simulateur');
});

test('unplugged, the output of the board stays in sight until the next run or choice', () => {
  const montree = (...evenements) => evenements.reduce(cibleSuivante, cibleInitiale(TOUT)).montree;
  assert.equal(montree(), 'simulateur');
  assert.equal(montree(BRANCHEE), 'carte');
  assert.equal(montree(BRANCHEE, DEBRANCHEE), 'carte');
  assert.equal(montree(BRANCHEE, DEBRANCHEE, { type: 'lancee' }), 'simulateur');
  assert.equal(montree(BRANCHEE, DEBRANCHEE, choisir('simulateur')), 'simulateur');
  assert.equal(montree(BRANCHEE, choisir('simulateur'), DEBRANCHEE), 'simulateur');
});

test('without WebUSB, the simulator only', () => {
  const sansCarte = { simulateur: true, carte: false };
  assert.equal(suivre(sansCarte), 'simulateur');
  assert.equal(suivre(sansCarte, choisir('carte')), 'simulateur');
});

test('without the simulator, the board only, connected or not', () => {
  const sansSimulateur = { simulateur: false, carte: true };
  assert.equal(suivre(sansSimulateur), 'carte');
  assert.equal(suivre(sansSimulateur, BRANCHEE, DEBRANCHEE), 'carte');
  assert.equal(suivre(sansSimulateur, choisir('simulateur')), 'carte');
});

test('nothing changes: the same state', () => {
  const etat = cibleInitiale({ simulateur: true, carte: false });
  assert.equal(cibleSuivante(etat, choisir('carte')), etat);
  assert.equal(cibleSuivante(etat, { type: 'lancee' }), etat);
});
