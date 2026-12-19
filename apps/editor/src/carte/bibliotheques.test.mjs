import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import {
  creerChargeurBibliotheques,
  ErreurBibliotheques,
  FORMAT_BIBLIOTHEQUES,
  indexValide,
} from './bibliotheques.mjs';

const VERSION = 'v0.75.0';
const fichier = (nom) => ({ nom, taille: 3, sha256: 'a'.repeat(64) });
const INDEX = {
  format: FORMAT_BIBLIOTHEQUES,
  version: VERSION,
  bibliotheques: [
    { nom: 'jacdac', fichiers: ['jacdac.mpy', 'jacdac_slider.mpy'].map(fichier) },
    { nom: 'autre', fichiers: [fichier('autre.mpy')] },
  ],
};
const BASE = '/bibliotheques/';

const reponse = (corps, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (corps instanceof Error) throw corps;
    return corps;
  },
  arrayBuffer: async () => new Uint8Array(corps).buffer,
});

const chargeur = (recuperer) =>
  creerChargeurBibliotheques({ base: BASE, version: VERSION, recuperer });
const type = (t, texte) => (e) =>
  e instanceof ErreurBibliotheques &&
  e.type === t &&
  e.message === texte &&
  e.recharger === (t === 'format');

test('the index is read once, checked with the server', async () => {
  const appels = [];
  const c = chargeur(async (...a) => {
    appels.push(a);
    return reponse(INDEX);
  });
  const [a, b] = await Promise.all([c.index(), c.index()]);
  assert.equal(a, INDEX);
  assert.equal(b, INDEX);
  assert.equal(await c.index(), INDEX);
  assert.deepEqual(appels, [['/bibliotheques/index.json', { cache: 'no-cache' }]]);
});

test('a failure says to check the connection, and is not remembered', async () => {
  const echecs = [
    () => Promise.reject(new TypeError('offline')),
    () => reponse({}, 404),
    () => reponse({}, 500),
    () => reponse(new SyntaxError('<html>')),
    () => reponse(null),
  ];
  for (const echec of echecs) {
    let premier = true;
    const c = chargeur(async () => {
      if (!premier) return reponse(INDEX);
      premier = false;
      return echec();
    });
    await assert.rejects(c.index(), type('reseau', TEXTES.bibliothequesReseau));
    assert.equal(await c.index(), INDEX);
  }
});

test('an index of another format or of another firmware asks to reload the page', async () => {
  const autres = [
    { ...INDEX, format: FORMAT_BIBLIOTHEQUES + 1 },
    { ...INDEX, format: undefined },
    { ...INDEX, version: 'v0.76.0' },
    { ...INDEX, bibliotheques: [{ nom: 'jacdac', fichiers: [] }] },
  ];
  for (const autre of autres) {
    await assert.rejects(
      chargeur(async () => reponse(autre)).index(),
      type('format', TEXTES.bibliothequesMisAJour),
    );
  }
});

test('a malformed library refuses the index', () => {
  assert.equal(indexValide(INDEX), true);
  const bon = fichier('a.mpy');
  for (const bibliotheques of [
    undefined,
    {},
    [],
    [null],
    [{ nom: '../x', fichiers: [bon] }],
    [{ nom: 'a' }],
    [{ nom: 'a', fichiers: [null] }],
    [{ nom: 'a', fichiers: [{ ...bon, nom: '../a.mpy' }] }],
    [{ nom: 'a', fichiers: [{ ...bon, nom: 'a.py' }] }],
    [{ nom: 'a', fichiers: [{ ...bon, taille: '3' }] }],
    [{ nom: 'a', fichiers: [{ ...bon, sha256: 'abc' }] }],
  ]) {
    assert.equal(indexValide({ ...INDEX, bibliotheques }), false, JSON.stringify(bibliotheques));
  }
  assert.equal(indexValide(null), false);
});
