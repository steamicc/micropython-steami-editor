import assert from 'node:assert/strict';
import test from 'node:test';
import { ongletMontre, ongletsPresents } from './ongletsReglages.mjs';

const TOUS = ongletsPresents({ voisins: true, stockage: true });
const programme = (p) => ({ capteurs: [], radio: false, jacdac: false, fichierUsb: false, ...p });
const montre = (p, reste) => ongletMontre({ presents: TOUS, programme: p, cle: 'a', ...reste });

test('a tab is there when it has something to show', () => {
  assert.deepEqual(ongletsPresents({ voisins: false, stockage: false }), ['capteurs']);
  assert.deepEqual(ongletsPresents({ voisins: true, stockage: false }), ['capteurs', 'voisins']);
  assert.deepEqual(TOUS, ['capteurs', 'voisins', 'stockage']);
});

test('the most useful tab of a program', () => {
  assert.equal(montre(programme({ radio: true })), 'voisins');
  assert.equal(montre(programme({ fichierUsb: true })), 'stockage');
  assert.equal(montre(programme({ capteurs: ['t'], radio: true, fichierUsb: true })), 'capteurs');
  assert.equal(montre(programme({ jacdac: true, radio: true })), 'capteurs');
  for (const p of [programme(), null, undefined]) assert.equal(montre(p), 'capteurs');
  // The file is there only once it is written.
  assert.equal(montre(programme({ fichierUsb: true }), { presents: ['capteurs'] }), 'capteurs');
});

test('the choice of the user stays for this project, while its tab is there', () => {
  const choix = { cle: 'a', onglet: 'stockage' };
  assert.equal(montre(programme({ radio: true }), { choix }), 'stockage');
  assert.equal(montre(programme({ radio: true }), { choix, cle: 'b' }), 'voisins');
  const presents = ['capteurs', 'voisins'];
  assert.equal(montre(programme({ radio: true }), { choix, presents }), 'voisins');
});
