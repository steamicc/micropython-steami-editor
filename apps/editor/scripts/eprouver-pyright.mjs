// Lists what the editor would say of the Python programs of a folder, those that MicroPython
// takes: on programs written by others, each line is a mistake to understand. By hand, after a
// build (it reads public/pyright/types.json).
//   node apps/editor/scripts/eprouver-pyright.mjs <folder> [folder...]
//   node apps/editor/scripts/eprouver-pyright.mjs --fautes <list.json>
// --fautes counts the misspelt names that it sees: [{ d, f, n }], the name n in the file f of the
// folder mut/<d>, beside the list.
import { readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { loadMicroPython } from '../moteur/micropython.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { dansNode, nomsMontres } from '../src/verification/banc.mjs';
import { creerCompilateur } from '../src/verification/compilation.mjs';
import { creerMoteurDeVerification } from '../src/verification/moteurDeVerification.mjs';

// A folder with more files is not a project.
const VOISINS_MAX = 12;
const API = new URL('../public/reference/api.json', import.meta.url);
const TYPES = new URL('../public/pyright/types.json', import.meta.url);

const api = completerApi(JSON.parse(await readFile(API, 'utf8')));
const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
const pyright = creerMoteurDeVerification({
  demarrer: dansNode,
  lireTypes: async () => JSON.parse(await readFile(TYPES, 'utf8')),
  delaiMs: 20_000,
});

const estPython = (nom) => nom.endsWith('.py');
const lire = async (chemin) => (await readFile(chemin, 'utf8')).replace(/\r\n?/g, '\n');

async function projetDe(chemin) {
  const dossier = dirname(chemin);
  const noms = (await readdir(dossier)).filter((n) => estPython(n) && n !== basename(chemin));
  if (noms.length > VOISINS_MAX) return [];
  return Promise.all(noms.map(async (nom) => ({ nom, contenu: await lire(join(dossier, nom)) })));
}

// The names shown for this file; null: no answer.
async function montrer(chemin, contenu) {
  const demande = { nom: basename(chemin), contenu, fichiers: await projetDe(chemin) };
  const erreurs = await pyright.analyser(demande);
  return erreurs && nomsMontres(demande, erreurs, api).map(({ nom }) => nom);
}

async function eprouver(dossiers) {
  let lus = 0;
  let signales = 0;
  for (const dossier of dossiers) {
    for (const relatif of (await readdir(dossier, { recursive: true })).filter(estPython).sort()) {
      const chemin = join(dossier, relatif);
      const contenu = await lire(chemin);
      if (compiler(contenu)) continue;
      lus += 1;
      const noms = await montrer(chemin, contenu);
      if (noms?.length === 0) continue;
      signales += 1;
      console.log(`${chemin}: ${noms ? [...new Set(noms)].join(' ') : 'no answer'}`);
    }
  }
  console.log(`${lus} programs, ${signales} reported`);
}

async function compterFautes(liste) {
  const fautes = JSON.parse(await readFile(liste, 'utf8'));
  let vues = 0;
  for (const { d, f, n } of fautes) {
    const chemin = join(dirname(liste), 'mut', d, f);
    vues += (await montrer(chemin, await lire(chemin)))?.includes(n) ?? 0;
  }
  console.log(`${vues} of ${fautes.length} seen`);
}

const [premier, ...reste] = process.argv.slice(2);
await (premier === '--fautes' ? compterFautes(reste[0]) : eprouver([premier, ...reste]));
pyright.arreter();
