// Compares the unknown names of the editor (src/reference/nomsInconnus.mjs) with those of Ruff
// (rule F821), on the examples of the board with a typing mistake put in a name. Run by hand,
// after a build, with ruff installed:
//   node apps/editor/scripts/comparer-ruff.mjs [seed]
// What only Ruff sees is a hint for the rule, or one of the cases where the editor says nothing
// on purpose.
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completerApi } from '../src/reference/micropython.mjs';
import { nomsInconnus } from '../src/reference/nomsInconnus.mjs';
import { analyserTexte } from '../src/reference/portee.mjs';

const EXEMPLES = new URL('../public/exemples/', import.meta.url);
const API = new URL('../public/reference/api.json', import.meta.url);
const PAR_PROGRAMME = 5;
const LETTRES_MIN = 3;

// The same mistakes for the same seed (a linear congruential generator).
function creerHasard(graine) {
  let x = graine;
  return (n) => {
    x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((x / 0x80000000) * n);
  };
}

// One letter forgotten, two in the wrong order, or one too many.
function abimer(nom, hasard) {
  const i = 1 + hasard(nom.length - 1);
  const sorte = hasard(3);
  if (sorte === 0) return nom.slice(0, i) + nom.slice(i + 1);
  if (sorte === 1 && i < nom.length - 1)
    return nom.slice(0, i) + nom[i + 1] + nom[i] + nom.slice(i + 2);
  return `${nom.slice(0, i)}e${nom.slice(i)}`;
}

async function programmes() {
  const textes = [];
  for (const chemin of (await readdir(EXEMPLES, { recursive: true })).sort()) {
    if (!chemin.endsWith('.json')) continue;
    const { fichiers = [] } = JSON.parse(await readFile(new URL(chemin, EXEMPLES), 'utf8'));
    for (const { nom, contenu } of fichiers) {
      if (nom.endsWith('.py')) textes.push({ chemin, nom, contenu });
    }
  }
  return textes;
}

function placesDesNoms(texte) {
  const { arbre, lire } = analyserTexte(texte);
  const places = [];
  arbre.iterate({
    enter({ name, node }) {
      if (name === 'VariableName' && node.to - node.from >= LETTRES_MIN)
        places.push({ de: node.from, nom: lire(node) });
    },
  });
  return places.filter(({ de, nom }) => texte.startsWith(nom, de));
}

function vusParRuff(dossier) {
  const { error, stdout } = spawnSync(
    'ruff',
    ['check', '--isolated', '--no-cache', '--select', 'F821', '--output-format', 'json', dossier],
    { encoding: 'utf8', maxBuffer: 1e9 },
  );
  if (error)
    throw new Error(`ruff cannot run (${error.code}): install it first, uv tool install ruff`);
  return JSON.parse(stdout);
}

const hasard = creerHasard(Number(process.argv[2] ?? 1));
const api = completerApi(JSON.parse(await readFile(API, 'utf8')));
const dossier = await mkdtemp(join(tmpdir(), 'noms-'));
try {
  const fautes = [];
  for (const { chemin, nom: fichier, contenu } of await programmes()) {
    const places = placesDesNoms(contenu);
    for (let k = 0; k < PAR_PROGRAMME && places.length > 0; k += 1) {
      const { de, nom } = places[hasard(places.length)];
      const abime = abimer(nom, hasard);
      if (abime === nom) continue;
      const texte = contenu.slice(0, de) + abime + contenu.slice(de + nom.length);
      const ici = `${fautes.length}.py`;
      await writeFile(join(dossier, ici), texte);
      const vue = nomsInconnus(analyserTexte(texte), api, fichier).some((n) => n.nom === abime);
      const ligne = texte.slice(0, de).split('\n').length;
      fautes.push({ ici, chemin, fichier, abime, ligne, vue, code: texte.split('\n')[ligne - 1] });
    }
  }
  const deRuff = new Set(
    vusParRuff(dossier).map(
      ({ filename, message }) => `${filename.split('/').at(-1)} ${message.match(/`(.*)`/)?.[1]}`,
    ),
  );
  for (const f of fautes) f.ruff = deRuff.has(`${f.ici} ${f.abime}`);
  const compter = (garder) => fautes.filter(garder).length;
  console.log(`${fautes.length} mistakes: the editor sees ${compter((f) => f.vue)}`);
  console.log(
    `Ruff sees ${compter((f) => f.ruff)}, the editor alone ${compter((f) => f.vue && !f.ruff)}`,
  );
  for (const f of fautes.filter(({ vue, ruff }) => ruff && !vue))
    console.log(`only Ruff: ${f.chemin} ${f.fichier}:${f.ligne} ${f.abime} | ${f.code.trim()}`);
} finally {
  await rm(dossier, { recursive: true });
}
