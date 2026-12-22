// The correct programs that the build has put in public/: the examples and the drivers of
// the board. None of them may be reported.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { completerApi } from '../reference/micropython.mjs';
import { nomsInconnus } from '../reference/nomsInconnus.mjs';
import { analyserTexte } from '../reference/portee.mjs';
import { charger } from '../simulateur/banc.mjs';
import { creerCompilateur } from './compilation.mjs';
import { diagnostiquer } from './diagnostic.mjs';

const EXEMPLES = new URL('../../public/exemples/', import.meta.url);
const API = new URL('../../public/reference/api.json', import.meta.url);

// [name, text] of the Python files of the examples: each one is a JSON file, with its
// files in it.
async function exemples() {
  const textes = [];
  for (const chemin of await readdir(EXEMPLES, { recursive: true })) {
    if (!chemin.endsWith('.json')) continue;
    const { fichiers = [] } = JSON.parse(await readFile(new URL(chemin, EXEMPLES), 'utf8'));
    for (const { nom, contenu } of fichiers) {
      if (nom.endsWith('.py')) textes.push([`${chemin}: ${nom}`, contenu]);
    }
  }
  return textes;
}

test('nothing is said of the examples and of the drivers', async () => {
  const { loadMicroPython, fichiers } = await charger();
  const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
  const pilotes = Object.entries(fichiers).filter(([nom]) => nom.endsWith('.py'));
  const programmes = await exemples();
  assert.ok(programmes.length > 0 && pilotes.length > 0);
  assert.ok(programmes.length + pilotes.length >= 300);
  const signales = [...programmes, ...pilotes]
    .map(([nom, texte]) => [nom, diagnostiquer(texte, compiler)])
    .filter(([, faute]) => faute);
  assert.deepEqual(signales, []);
});

test('no name of the examples and of the drivers is unknown', async () => {
  const api = completerApi(JSON.parse(await readFile(API, 'utf8')));
  const { fichiers } = await charger();
  const pilotes = Object.entries(fichiers).filter(([nom]) => nom.endsWith('.py'));
  const programmes = await exemples();
  assert.ok(programmes.length >= 250 && pilotes.length >= 100);
  const signales = [...programmes, ...pilotes].flatMap(([nom, texte]) =>
    nomsInconnus(analyserTexte(texte), api, nom.split(/[ /]/).at(-1)).map((n) => [nom, n.nom]),
  );
  assert.deepEqual(signales, []);
});
