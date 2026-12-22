// The correct programs that the build has put in public/: the examples and the drivers of
// the board. None of them may be reported, with the types that the build made.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test, { after } from 'node:test';
import { charger } from '../simulateur/banc.mjs';
import { completerApi } from '../reference/micropython.mjs';
import { creerWorker, nomsMontres } from './bancPyright.mjs';
import { creerCompilateur } from './compilation.mjs';
import { creerPyright } from './pyright.mjs';
import { traduire } from './traduire.mjs';
import { trancher } from './trancher.mjs';

const EXEMPLES = new URL('../../public/exemples/', import.meta.url);
const API = new URL('../../public/reference/api.json', import.meta.url);
const TYPES = new URL('../../public/pyright/types.json', import.meta.url);

const pyright = creerPyright({
  creerWorker,
  lireTypes: async () => JSON.parse(await readFile(TYPES, 'utf8')),
  delaiMs: 20_000,
});
after(() => pyright.arreter());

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

test('nothing is said of the examples and of the drivers', { timeout: 300_000 }, async () => {
  const { loadMicroPython, fichiers: fichiersDuSimulateur } = await charger();
  const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
  // The pyb of the simulator is over a machine of its own.
  const lib = Object.entries(fichiersDuSimulateur).filter(([nom]) => nom !== '/lib/pyb.py');
  const pilotes = lib.map(([chemin, contenu]) => ({
    chemin,
    fichiers: [{ nom: chemin.split('/').at(-1), contenu }],
  }));
  const api = completerApi(JSON.parse(await readFile(API, 'utf8')));
  let lus = 0;
  const signales = [];
  // As in the editor, with the other files of the project.
  for (const { chemin, fichiers } of [...(await projets()), ...pilotes]) {
    for (const { nom, contenu } of fichiers.filter((f) => f.nom.endsWith('.py'))) {
      lus += 1;
      const erreurs = await pyright.analyser({ nom, contenu, fichiers });
      assert.ok(erreurs, `${chemin}: ${nom}: no answer`);
      const { ecriture } = traduire(contenu, erreurs, nom);
      const noms = nomsMontres({ nom, contenu, fichiers }, erreurs, api);
      const faute = trancher(contenu, ecriture, compiler);
      if (faute) signales.push([chemin, nom, faute]);
      signales.push(...noms.map((n) => [chemin, nom, n.nom]));
      // Pyright alone, on the examples: none of its errors has to be hidden there.
      if (!chemin.startsWith('/lib/'))
        signales.push(...erreurs.map((e) => [chemin, nom, e.code, ...e.valeurs]));
    }
  }
  assert.ok(lus >= 400, `${lus}`);
  assert.deepEqual(signales, []);
});
