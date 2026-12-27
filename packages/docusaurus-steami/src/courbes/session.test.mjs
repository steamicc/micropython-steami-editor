import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { sessionAvecCourbes } from './session.mjs';

const aussitot = { planifier: (fn) => fn() };

test('les courbes suivent le programme en cours, et lui seul', () => {
  const courbes = creerCourbes(aussitot);
  const session = creerSession(aussitot);
  const programme = sessionAvecCourbes(session, courbes);
  const noms = () => courbes.etat.graphiques.map((g) => g.nom);

  const premier = programme.commencer('a');
  programme.ajouterSortie(premier, 'x: 1\n');
  // Une commande de la ligne « >>> ».
  session.ajouterSortie(premier, 'y: 1\n');
  assert.deepEqual(noms(), ['x']);
  assert.equal(programme.etat.sortie, 'x: 1\ny: 1\n');

  const second = programme.commencer('b');
  assert.deepEqual(noms(), []);
  programme.ajouterSortie(premier, 'x: 2\n');
  programme.ajouterSortie(second, 'z: 2\n');
  assert.deepEqual(noms(), ['z']);
});
