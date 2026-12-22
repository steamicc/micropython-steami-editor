// The correct programs that the build has put in public/: the examples and the drivers of
// the board. None of them may be reported.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { apiDuProjet } from '../reference/fichiers.mjs';
import { completerApi } from '../reference/micropython.mjs';
import { nomsInconnus } from '../reference/nomsInconnus.mjs';
import { analyserTexte } from '../reference/portee.mjs';
import { charger } from '../simulateur/banc.mjs';
import { creerCompilateur } from './compilation.mjs';
import { diagnostiquer } from './diagnostic.mjs';

const EXEMPLES = new URL('../../public/exemples/', import.meta.url);
const API = new URL('../../public/reference/api.json', import.meta.url);

// { chemin, fichiers: [{ nom, contenu }] } of the examples: each one is a JSON file, with its
// files in it.
async function projets() {
  const lus = [];
  for (const chemin of await readdir(EXEMPLES, { recursive: true })) {
    if (!chemin.endsWith('.json')) continue;
    const { fichiers = [] } = JSON.parse(await readFile(new URL(chemin, EXEMPLES), 'utf8'));
    lus.push({ chemin, fichiers });
  }
  return lus;
}

// [name, text] of their Python files.
const exemples = async () =>
  (await projets()).flatMap(({ chemin, fichiers }) =>
    fichiers
      .filter(({ nom }) => nom.endsWith('.py'))
      .map(({ nom, contenu }) => [`${chemin}: ${nom}`, contenu]),
  );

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
  const pilotes = Object.entries(fichiers).map(([nom, contenu]) => ({
    chemin: nom,
    fichiers: [{ nom: nom.split('/').at(-1), contenu }],
  }));
  let lus = 0;
  const signales = [];
  // As in the editor, with the other files of the project.
  for (const { chemin, fichiers: siens } of [...(await projets()), ...pilotes]) {
    for (const { nom, contenu } of siens.filter((f) => f.nom.endsWith('.py'))) {
      lus += 1;
      const inconnus = nomsInconnus(analyserTexte(contenu), apiDuProjet(api, siens, nom), nom);
      signales.push(...inconnus.map((n) => [chemin, nom, n.nom]));
    }
  }
  assert.ok(lus >= 400);
  assert.deepEqual(signales, []);
});
