import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decrire } from '../bus/phrases.mjs';
import { trame } from '../simulateur/puces/ligneJacdac.mjs';
import { creerEchangesReels } from './echangesReels.mjs';

const CURSEUR = [0x1a, 0x2b, 3, 4, 5, 6, 7, 8];
const modules = () => ({ '1a2b030405060708': [0x1f274746] });
const question = trame(CURSEUR, 1, [{ index: 1, commande: 0x1101, charge: [] }]);
const reponse = (haut) => trame(CURSEUR, 0, [{ index: 1, commande: 0x1101, charge: [0, haut] }]);
const presence = trame(CURSEUR, 0, [
  { index: 0, commande: 0, charge: [0x1f, 3, 1, 0, 0x46, 0x47, 0x27, 0x1f] },
]);

const creer = (options) => creerEchangesReels({ modules, planifier: (fn) => fn(), ...options });

test('a question and its reply are one exchange, told with its value', () => {
  const reels = creer();
  reels.trame(question);
  assert.equal(reels.etat.liste.length, 0);
  reels.trame(reponse(0x80));
  const [echange] = reels.etat.liste;
  assert.equal(echange.origine, 'carte');
  assert.equal(echange.parties.length, 2);
  assert.match(decrire(echange).phrase, /potentiomètre.*50 %/s);
});

test('announces go to the background', () => {
  const reels = creer();
  reels.trame(presence);
  assert.equal(reels.etat.liste.length, 0);
  assert.equal(reels.etat.fond.liste.length, 1);
});

test('the oldest are forgotten, and counted', () => {
  const reels = creer();
  for (let i = 0; i < 600; i++) {
    reels.trame(question);
    reels.trame(reponse(i & 0xff));
  }
  const { liste, oublies } = reels.etat;
  assert.equal(liste.length + oublies, 600);
  assert.ok(oublies > 0);
});

test('many frames make one publication', () => {
  let faire;
  let fois = 0;
  const reels = creer({ planifier: (fn) => (faire = fn) });
  reels.abonner(() => fois++);
  for (let i = 0; i < 5; i++) {
    reels.trame(question);
    reels.trame(reponse(i));
  }
  faire();
  assert.equal(fois, 1);
  assert.equal(reels.etat.liste.length, 5);
});

test('another program starts from nothing, what waited included', () => {
  let faire;
  const reels = creer({ planifier: (fn) => (faire = fn) });
  reels.trame(presence);
  reels.trame(question);
  const { essai } = reels.etat;
  reels.vider();
  faire();
  assert.deepEqual([reels.etat.liste, reels.etat.fond.liste], [[], []]);
  assert.notEqual(reels.etat.essai, essai);
  reels.trame(reponse(1));
  faire();
  assert.equal(reels.etat.liste.length, 0);
});
