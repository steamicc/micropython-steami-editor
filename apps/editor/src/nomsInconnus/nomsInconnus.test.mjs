import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from '../reference/fausseApi.mjs';
import { creerNomsInconnus } from './nomsInconnus.mjs';

const { duProgramme } = creerNomsInconnus(fausseApi());

const LED = 'from steami import Led\nl = Led()\n';
const constat = (texte, sorte, nom, existe = false) => {
  const de = texte.indexOf(nom);
  return { sorte, nom, de, a: de + nom.length, existe };
};
const demander = (contenu, constats, options) =>
  duProgramme(constats, { nom: 'main.py', contenu, fichiers: [] }, options);

test('duProgramme: the names only, in the order of the text, each with its advice', () => {
  const texte = `${LED}pritn(l)\nl.onn()\n`;
  const onn = constat(texte, 'membre', 'onn');
  const pritn = constat(texte, 'nom', 'pritn');
  const signe = { sorte: 'signeOuvert', de: 0, a: 1, existe: false };
  assert.deepEqual(demander(texte, [onn, signe, pritn]), [
    { nom: 'pritn', de: pritn.de, a: pritn.a, aide: 'proche', proposition: 'print', objet: null },
    { nom: 'onn', de: onn.de, a: onn.a, aide: 'membre', proposition: 'on', objet: 'l' },
  ]);
});

test('duProgramme: after a dot, not a name that some type has', () => {
  const texte = `${LED}l.onn()\n`;
  assert.equal(demander(texte, [constat(texte, 'membre', 'onn')]).length, 1);
  assert.deepEqual(demander(texte, [constat(texte, 'membre', 'onn', true)]), []);
});

test('duProgramme: not what is in a comment', () => {
  const texte = 'm = []  # type: Liste\n';
  assert.deepEqual(demander(texte, [constat(texte, 'nom', 'Liste')]), []);
});

test('duProgramme: at most max names, without those that are not sure', () => {
  const noms = Array.from({ length: 30 }, (_, i) => `nom_${i}_`);
  const texte = `x.bleu\n${noms.join('\n')}\n`;
  const constats = [constat(texte, 'membre', 'bleu'), ...noms.map((n) => constat(texte, 'nom', n))];
  assert.deepEqual(
    demander(texte, constats, { max: 20 }).map(({ nom }) => nom),
    noms.slice(0, 20),
  );
  assert.equal(demander(texte, constats).length, 30);
});

test('duProgramme: the files of the project are read only when a name has to be confirmed', () => {
  let lus = 0;
  const autre = {
    nom: 'a.py',
    get contenu() {
      lus += 1;
      return '';
    },
  };
  const demande = (contenu) => ({ nom: 'main.py', contenu, fichiers: [autre] });
  const ouvert = 'print(1\n';
  assert.deepEqual(duProgramme([constat(ouvert, 'signeOuvert', '(')], demande(ouvert)), []);
  // Hidden by the import: nobody knows.
  const etoile = 'from ailleurs import *\npritn(1)\n';
  assert.deepEqual(duProgramme([constat(etoile, 'nom', 'pritn')], demande(etoile)), []);
  assert.equal(lus, 0);
  const texte = 'pritn(1)\n';
  assert.equal(duProgramme([constat(texte, 'nom', 'pritn')], demande(texte)).length, 1);
  assert.ok(lus > 0);
});
