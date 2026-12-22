// The correct programs that the build has put in public/: the examples and the drivers of
// the board. None of them may be reported.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { charger } from '../simulateur/banc.mjs';
import { creerCompilateur } from './compilation.mjs';
import { diagnostiquer } from './diagnostic.mjs';

const EXEMPLES = new URL('../../public/exemples/', import.meta.url);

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
