import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from '../reference/fausseApi.mjs';
import { creerNomsInconnus } from './nomsInconnus.mjs';

const { duProgramme, deLErreur } = creerNomsInconnus(fausseApi());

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
  // It does not hide the next one, nor count.
  const suite = `${texte}l.offf()\n`;
  const constats = [constat(suite, 'membre', 'onn', true), constat(suite, 'membre', 'offf')];
  assert.deepEqual(
    demander(suite, constats, { max: 1 }).map(({ nom }) => nom),
    ['offf'],
  );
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

// The name of an error of the program main.py.
const chercherDans =
  (noms, contenu, autres = []) =>
  (type, nom, ligne) =>
    noms.deLErreur(
      { type, nom, ligne },
      { fichier: 'main.py', fichiers: [{ nom: 'main.py', contenu }, ...autres] },
    );

test('deLErreur: a name alone, on its line, with the files of the project', () => {
  const contenu = 'x = 1\npritn(x)\npritn(2)\nmesurer()\nascii(3)\nbidule()\n';
  const autres = [{ nom: 'capteurs.py', contenu: 'def mesurer():\n    return 1\n' }];
  const chercher = chercherDans({ deLErreur }, contenu, autres);
  const de = contenu.lastIndexOf('pritn');
  assert.deepEqual(chercher('NameError', 'pritn', 3), {
    ...{ nom: 'pritn', de, a: de + 5, ligne: 3 },
    ...{ aide: 'proche', proposition: 'print', objet: null },
  });
  assert.equal(chercher('NameError', 'mesurer', 4).proposition, 'from capteurs import mesurer');
  const { aide, proposition } = chercher('NameError', 'ascii', 5);
  assert.deepEqual([aide, proposition], ['absent', null]);
  // It is not on this line, or not in the program, or the file is not there.
  assert.equal(chercher('NameError', 'pritn', 1), null);
  assert.equal(chercher('NameError', 'y', 1), null);
  assert.equal(
    deLErreur({ type: 'NameError', nom: 'x', ligne: 1 }, { fichier: 'b.py', fichiers: autres }),
    null,
  );
  // Nothing to write instead: nobody knows it, or it is read before it is created.
  assert.equal(chercher('NameError', 'bidule', 6), null);
  assert.equal(chercher('NameError', 'x', 2), null);
});

test('deLErreur: after a dot, and in an import', () => {
  const contenu =
    'from steami import Led, Ledd\nled = Led()\nled.onn(1)\nprint(led.offf, led.offf)\nled.on\n';
  const chercher = chercherDans({ deLErreur }, contenu);
  const onn = chercher('AttributeError', 'onn', 3);
  assert.deepEqual([onn.aide, onn.objet, onn.proposition], ['membre', 'led', 'on']);
  assert.equal(contenu.slice(onn.de, onn.a), 'onn');
  // Twice on the line, with the same advice: the first one.
  const offf = chercher('AttributeError', 'offf', 4);
  assert.deepEqual([offf.aide, offf.objet, offf.proposition], ['membre', 'led', 'off']);
  assert.equal(offf.de, contenu.indexOf('offf'));
  // It is there: the object is not what one thinks, but no other name is better.
  assert.equal(chercher('AttributeError', 'on', 5), null);
  // steami raises an AttributeError for a name that it does not have.
  for (const type of ['ImportError', 'AttributeError']) {
    const ledd = chercher(type, 'Ledd', 1);
    assert.deepEqual([ledd.aide, ledd.objet, ledd.proposition], ['importe', 'steami', 'Led']);
  }
});

test('deLErreur: a name of elsewhere, also in a program that runs there', () => {
  const random = { ...fausseApi().modules.random, noms: ['randint', 'choice', 'randrange'] };
  const machine = { ...random, fonctions: {}, noms: ['ADC', 'Pin'] };
  const lue = { ...fausseApi(), modules: { ...fausseApi().modules, random, machine } };
  const contenu =
    'try:\n    import numpy\nexcept ImportError:\n    import random, machine\nrandom.shuffle([1])\nmachine.DAC(1)\nfrom machine import I2S\nrandom.gauss(0, 1)\n';
  const chercher = chercherDans(creerNomsInconnus(lue), contenu);
  const lire = (...erreur) => {
    const { aide, avant, proposition } = chercher(...erreur) ?? {};
    return [aide, avant, proposition];
  };
  assert.deepEqual(lire('AttributeError', 'shuffle', 5), ['ordinateur', 'random.', 'unParUn']);
  assert.deepEqual(lire('AttributeError', 'DAC', 6), ['autreCarte', 'machine.', null]);
  assert.deepEqual(lire('ImportError', 'I2S', 7), ['autreCarte', '', null]);
  // Nothing to write instead: to know that it is not there is enough.
  assert.deepEqual(lire('AttributeError', 'gauss', 8), ['ordinateur', 'random.', null]);
});

test('deLErreur: twice on the line, the same advice or none', () => {
  const chercher = chercherDans(
    { deLErreur },
    `${LED}m = Led()\nprint(l.onn, m.onn)\nprint(l.onn, x.onn)\nprint(x.onn, l.onn)\n`,
  );
  // Nobody knows which one failed: the objects are not the same.
  for (const ligne of [4, 5, 6]) assert.equal(chercher('AttributeError', 'onn', ligne), null);

  const time = { source: 'micropython', classes: {}, instances: {}, fonctions: {}, constantes: [] };
  const lue = fausseApi();
  lue.modules.time = { ...time, noms: ['sleep', 'ticks_ms', 'ticks_diff'] };
  const contenu =
    'import time\nimport time as t\nprint(time.monotonic() - time.monotonic())\nprint(time.monotonic() - t.monotonic())\n';
  const duTemps = chercherDans(creerNomsInconnus(lue), contenu);
  const { aide, avant, de } = duTemps('AttributeError', 'monotonic', 3);
  assert.deepEqual([aide, avant, de], ['ordinateur', 'time.', contenu.indexOf('monotonic')]);
  // What to write is not the same.
  assert.equal(duTemps('AttributeError', 'monotonic', 4), null);
});

test('deLErreur: the kind of the name is the one of the error', () => {
  const chercher = chercherDans({ deLErreur }, `${LED}l.onn(pritn)\n`);
  assert.equal(chercher('NameError', 'onn', 3), null);
  assert.equal(chercher('AttributeError', 'pritn', 3), null);
  for (const type of ['ValueError', 'toString', undefined])
    assert.equal(chercher(type, 'pritn', 3), null);
  assert.equal(chercher('NameError', undefined, 3), null);
});

test('deLErreur: sure, where duProgramme is not', () => {
  // The name is written in a text: it may exist.
  const texte = `${LED}t = 'onn'\nl.onn()\n`;
  const de = texte.lastIndexOf('onn');
  assert.deepEqual(demander(texte, [{ ...constat(texte, 'membre', 'onn'), de, a: de + 3 }]), []);
  assert.equal(chercherDans({ deLErreur }, texte)('AttributeError', 'onn', 4).proposition, 'on');
});

test('deLErreur: the drivers, of which some names may be missing', () => {
  const pilote = {
    source: 'lib',
    classes: {
      BME280: { init: [], methodes: { temperature: [] }, proprietes: [], constantes: [] },
    },
    instances: {},
    fonctions: {},
    constantes: [],
  };
  const lue = fausseApi();
  lue.modules.bme280 = pilote;
  const chercher = chercherDans(
    creerNomsInconnus(lue),
    'from bme280 import BME280\nc = BME280(1)\nc.temperatur()\nfrom bme280 import BME28\n',
  );
  assert.equal(chercher('AttributeError', 'temperatur', 3).proposition, 'temperature');
  assert.equal(chercher('ImportError', 'BME28', 4).proposition, 'BME280');
});
