// Lists what the editor would say of the Python programs of a folder, those that MicroPython
// takes: on programs written by others, each line is a mistake to understand. By hand, after a
// build (it reads public/pyright/types.json).
//   node apps/editor/scripts/eprouver-pyright.mjs <folder> [folder...]
import { readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { loadMicroPython } from '../moteur/micropython.mjs';
import { creerWorker } from '../src/verification/bancPyright.mjs';
import { creerCompilateur } from '../src/verification/compilation.mjs';
import { creerPyright } from '../src/verification/pyright.mjs';
import { traduire } from '../src/verification/traduire.mjs';

// A folder with more files is not a project.
const VOISINS_MAX = 12;
const TYPES = new URL('../public/pyright/types.json', import.meta.url);

const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
const pyright = creerPyright({
  creerWorker,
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

let lus = 0;
let signales = 0;
for (const dossier of process.argv.slice(2)) {
  for (const relatif of (await readdir(dossier, { recursive: true })).filter(estPython).sort()) {
    const chemin = join(dossier, relatif);
    const contenu = await lire(chemin);
    if (compiler(contenu)) continue;
    lus += 1;
    const nom = basename(chemin);
    const erreurs = await pyright.analyser({ nom, contenu, fichiers: await projetDe(chemin) });
    if (!erreurs) console.log(`${chemin}: no answer`);
    const { noms } = traduire(contenu, erreurs ?? [], nom);
    if (noms.length === 0) continue;
    signales += 1;
    console.log(`${chemin}: ${[...new Set(noms.map((n) => n.nom))].join(' ')}`);
  }
}
console.log(`${lus} programs, ${signales} reported`);
pyright.arreter();
