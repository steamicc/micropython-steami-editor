import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { messageDe } from './message.mjs';

const T = TEXTES.verification;
const faute = (cause, detail = null, ligne = 2) => ({ cause, detail, ligne });

// The causes as these modules have them: a new one without a message fails here.
const SOURCES = ['traduire.mjs', 'trancher.mjs'];
function causes() {
  const lire = (nom) => readFileSync(new URL(nom, import.meta.url), 'utf8');
  const lues = SOURCES.flatMap((nom) => [...lire(nom).matchAll(/'(\w+)'/g)].map(([, mot]) => mot));
  const connues = new Set(lues.filter((mot) => mot in T && mot !== 'tabulation'));
  const ecrites = SOURCES.flatMap((nom) => [...lire(nom).matchAll(/cause: '(\w+)'/g)]);
  for (const [, cause] of ecrites) connues.add(cause);
  return connues;
}

const DETAILS = {
  ouvert: ['(', '[', '{'],
  fermeEnTrop: [')', ']', '}'],
  orphelin: ['else', 'elif', 'except', 'finally', 'tabulation'],
  horsFonction: ['return', 'yield', 'await', 'tabulation'],
  horsBoucle: ['break', 'continue', 'tabulation'],
  blocVide: [null, 'tabulation'],
  blocVideFin: [null, 'commentaire', 'tabulation'],
  trySeul: [null, 'tabulation'],
  tropDecale: [null, 'tabulation'],
  decalageInconnu: [null, 'tabulation'],
};

test('every cause has a message', () => {
  const toutes = causes();
  assert.equal(toutes.size, 15);
  for (const cause of toutes) {
    for (const detail of DETAILS[cause] ?? [null]) {
      const message = messageDe(faute(cause, detail));
      assert.match(message, /\.$/, `${cause} ${detail}`);
      assert.doesNotMatch(message, /undefined|null/);
    }
  }
});

test('the message names the sign or the word', () => {
  assert.equal(messageDe(faute('ouvert', '[')), 'Ce crochet n’est jamais fermé.');
  assert.equal(messageDe(faute('orphelin', 'else')), 'Ce else ne suit aucun if au même décalage.');
  assert.equal(
    messageDe(faute('orphelin', 'finally')),
    'Ce finally ne suit aucun try au même décalage.',
  );
  assert.equal(
    messageDe(faute('horsBoucle', 'break')),
    'break ne sert que dans une boucle (for ou while).',
  );
});

test('three mistakes have a message of their own', () => {
  assert.equal(
    messageDe(faute('tropDecale', null, 1)),
    'Cette ligne est trop décalée : la première ligne commence au bord, sans espace.',
  );
  assert.equal(messageDe(faute('tropDecale', null, 2)), T.tropDecale());
  assert.equal(
    messageDe(faute('blocVideFin', 'commentaire')),
    'Il manque la suite : au moins une ligne décalée de quatre espaces sous celle-ci. Un commentaire ne compte pas.',
  );
  assert.equal(
    messageDe(faute('horsFonction', 'await')),
    'await ne sert que dans une fonction async def.',
  );
});

test('tabs mixed with spaces: one sentence, whatever the cause', () => {
  for (const cause of [
    'blocVide',
    'blocVideFin',
    'trySeul',
    'tropDecale',
    'decalageInconnu',
    'orphelin',
    'horsFonction',
    'horsBoucle',
  ])
    assert.equal(
      messageDe(faute(cause, 'tabulation')),
      'Des tabulations et des espaces sont mélangés au début des lignes : remplacer chaque tabulation par quatre espaces.',
    );
});

test('the sentences of an unknown name', () => {
  const dire = (detail, aide = null, proposition = null) =>
    messageDe({ cause: 'nomInconnu', detail, aide, proposition, ligne: 1 });
  assert.equal(dire('sleep', 'module', 'time.sleep'), 'Nom inconnu : sleep. Écrire time.sleep ?');
  assert.equal(
    dire('sleep', 'import', 'from time import sleep'),
    'Nom inconnu : sleep. Il manque peut-être un import : from time import sleep',
  );
  assert.equal(dire('pritn', 'proche', 'print'), 'Nom inconnu : pritn. Peut-être print ?');
  assert.equal(
    dire('self', 'soi', 'def f(self)'),
    'Nom inconnu : self. Il manque self entre les parenthèses de la fonction : def f(self)',
  );
  assert.equal(
    dire('bonjour'),
    'Nom inconnu : bonjour. Le créer avant de s’en servir, ou le mettre entre guillemets si c’est un texte.',
  );
});
