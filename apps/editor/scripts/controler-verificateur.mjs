// Says whether a checker does what the editor asks of it: src/verification/CHECKER.md. By hand,
// after a build (it reads public/), some minutes.
//   node apps/editor/scripts/controler-verificateur.mjs [--adaptateur <module>] [--sans-reseau]
//     [--fautes <n>]
// Without --adaptateur, the checker of the editor. The module gives demarrer (see
// moteurDeVerification.mjs) and poids, the compressed bytes to download, without the types. It is
// compared with the checker of the editor. --sans-reseau: without the programs of others, taken
// from GitHub into node_modules/.cache. --fautes: only the first n mistakes, for a slow one.
// Exit code 1 when a condition is not met.
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { loadMicroPython } from '../moteur/micropython.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { dansNode, nomsMontres } from '../src/verification/banc.mjs';
import { CAS } from '../src/verification/cas.mjs';
import { creerCompilateur } from '../src/verification/compilation.mjs';
import { DE_NOMS } from '../src/verification/constats.mjs';
import { creerMoteurDeVerification } from '../src/verification/moteurDeVerification.mjs';
import { traduire } from '../src/verification/traduire.mjs';
import { glisserFautes } from './fautes.mjs';

const EDITEUR = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(EDITEUR, '..', '..', 'node_modules', '.cache', 'steami-verificateur');
// A folder with more files is not a project.
const VOISINS_MAX = 12;

const POIDS_MAX = 1_000_000;
const PART_MIN = 0.95; // of what the checker of the editor sees

const depotDe = (chemin) => chemin.split('/')[0];
// Why a program of someone else is reported though nothing is wrong with the checker, or null.
export function raisonDe(chemin, raisons) {
  const dedans = chemin.slice(depotDe(chemin).length + 1);
  const trouvee = raisons.find(
    ({ depot, fichiers }) => depot === depotDe(chemin) && new RegExp(fichiers).test(dedans),
  );
  return trouvee?.raison ?? null;
}

// corpus: { api, types, justes, exterieurs, cas, fautes, raisons }. justes, exterieurs: [{ nom,
// contenu, fichiers, chemin }]; cas: those of cas.mjs; fautes: see fautes.mjs.
export async function mesurer({ demarrer, poids }, corpus) {
  const moteur = creerMoteurDeVerification({
    demarrer,
    lireTypes: async () => corpus.types,
    delaiMs: 60_000,
  });
  const durees = [];
  async function analyser({ nom, contenu, fichiers }) {
    const depart = performance.now();
    const constats = await moteur.analyser({ nom, contenu, fichiers });
    durees.push(performance.now() - depart);
    return constats;
  }
  async function lireJustes(programmes, accepte = () => false) {
    const fautifs = [];
    for (const programme of programmes) {
      const chemin = programme.chemin ?? programme.nom;
      const constats = await analyser(programme);
      const noms = constats && nomsMontres(programme, constats, corpus.api).map(({ nom }) => nom);
      if (noms?.length === 0) continue;
      if (noms && accepte(chemin)) continue;
      fautifs.push(`${chemin}: ${noms ? [...new Set(noms)].join(' ') : 'no answer'}`);
    }
    return { lus: programmes.length, fautifs };
  }

  const justes = await lireJustes(corpus.justes);
  const exterieurs = await lireJustes(
    corpus.exterieurs,
    (chemin) => raisonDe(chemin, corpus.raisons) !== null,
  );
  const ecriture = { total: corpus.cas.length, vues: 0, bien: 0, fautifs: [] };
  for (const [marque, cause, detail] of corpus.cas) {
    const contenu = marque.replace(/[‹›]/g, '');
    const constats = (await analyser({ nom: 'main.py', contenu, fichiers: [] })) ?? [];
    if (constats.some(({ sorte }) => !DE_NOMS.includes(sorte))) ecriture.vues += 1;
    const { ecriture: lue } = traduire(contenu, constats, 'main.py');
    const attendue = cause && [cause, detail, marque.indexOf('‹'), marque.indexOf('›') - 1];
    const trouvee = lue && [lue.cause, lue.detail, lue.de, lue.a];
    if (JSON.stringify(trouvee) === JSON.stringify(attendue)) ecriture.bien += 1;
    else ecriture.fautifs.push(`${JSON.stringify(marque)}: ${trouvee?.join(' ') ?? 'nothing'}`);
  }
  const fautes = { total: corpus.fautes.length, vues: 0 };
  for (const { fichier, contenu, fichiers, mis } of corpus.fautes) {
    const demande = { nom: fichier, contenu, fichiers };
    const constats = (await analyser(demande)) ?? [];
    if (nomsMontres(demande, constats, corpus.api).some(({ nom }) => nom === mis)) fautes.vues += 1;
  }
  moteur.arreter();
  const types = gzipSync(JSON.stringify(corpus.types), { level: 9 }).length;
  const mediane = Math.round(durees.sort((x, y) => x - y)[durees.length >> 1] ?? 0);
  return { justes, exterieurs, ecriture, fautes, poids: poids + types, mediane };
}

// The conditions, [{ cle, dit, mesure, reference, tenue }]. reference: the measure of the checker
// of the editor, on the same programs.
export function juger(mesure, reference) {
  const part = (lire) => lire(mesure) >= PART_MIN * lire(reference);
  const ligne = (cle, dit, tenue, montrer) => ({
    cle,
    dit,
    tenue,
    mesure: montrer(mesure),
    reference: montrer(reference),
  });
  const reportes = ({ lus, fautifs }) => `${fautifs.length} of ${lus}`;
  return [
    ligne('justes', 'our correct programs reported: 0', mesure.justes.fautifs.length === 0, (m) =>
      reportes(m.justes),
    ),
    ligne(
      'exterieurs',
      'those of others, without a known reason: 0',
      mesure.exterieurs.fautifs.length === 0,
      (m) => reportes(m.exterieurs),
    ),
    ligne(
      'ecriture',
      'mistakes of writing seen: as many',
      mesure.ecriture.vues >= reference.ecriture.vues,
      (m) => `${m.ecriture.vues} of ${m.ecriture.total}`,
    ),
    ligne(
      'explications',
      'and well explained: 95 %',
      part((m) => m.ecriture.bien),
      (m) => `${m.ecriture.bien} of ${m.ecriture.total}`,
    ),
    ligne(
      'fautes',
      'misspelt names seen: 95 %',
      part((m) => m.fautes.vues),
      (m) => `${m.fautes.vues} of ${m.fautes.total}`,
    ),
    ligne('poids', 'compressed: under 1 MB', mesure.poids <= POIDS_MAX, (m) =>
      m.poids ? `${Math.round(m.poids / 1000)} kB` : '?',
    ),
  ];
}

// ---- The programs.

const estPython = (nom) => nom.endsWith('.py');
const lireJson = async (chemin) => JSON.parse(await readFile(join(EDITEUR, chemin), 'utf8'));

async function lireExemples() {
  const projets = [];
  for (const chemin of (
    await readdir(join(EDITEUR, 'public/exemples'), { recursive: true })
  ).sort()) {
    if (!chemin.endsWith('.json')) continue;
    const { fichiers = [] } = await lireJson(join('public/exemples', chemin));
    if (fichiers.some(({ nom }) => estPython(nom))) projets.push({ chemin, fichiers });
  }
  return projets;
}

const lancer = promisify(execFile);
// The programs of a repository, at its commit, that MicroPython takes.
async function lireDepot({ depot, commit }, compiler) {
  const nom = basename(depot);
  const dossier = join(CACHE, `${nom}-${commit.slice(0, 12)}`);
  await mkdir(dossier, { recursive: true });
  const git = (...args) => lancer('git', ['-C', dossier, ...args]);
  if (!(await readdir(dossier)).includes('.git')) await git('init', '--quiet');
  const la = await git('rev-parse', 'HEAD').catch(() => null);
  if (la?.stdout.trim() !== commit) {
    await git('fetch', '--quiet', '--depth', '1', depot, commit);
    await git('checkout', '--quiet', '--detach', commit);
  }
  const lire = async (chemin) => (await readFile(chemin, 'utf8')).replace(/\r\n?/g, '\n');
  const programmes = [];
  for (const relatif of (await readdir(dossier, { recursive: true })).filter(estPython).sort()) {
    const contenu = await lire(join(dossier, relatif));
    if (compiler(contenu)) continue;
    const ici = join(dossier, dirname(relatif));
    const voisins = (await readdir(ici)).filter((n) => estPython(n) && n !== basename(relatif));
    const fichiers =
      voisins.length > VOISINS_MAX
        ? []
        : await Promise.all(
            voisins.map(async (n) => ({ nom: n, contenu: await lire(join(ici, n)) })),
          );
    programmes.push({ chemin: `${nom}/${relatif}`, nom: basename(relatif), contenu, fichiers });
  }
  return programmes;
}

async function lireCorpus({ sansReseau, nbFautes }) {
  const api = completerApi(await lireJson('public/reference/api.json'));
  const projets = await lireExemples();
  const depots = await lireJson('scripts/programmes-exterieurs.json');
  const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
  const exterieurs = [];
  for (const depot of sansReseau ? [] : depots)
    exterieurs.push(...(await lireDepot(depot, compiler)));
  return {
    api,
    types: await lireJson('public/pyright/types.json'),
    justes: projets.flatMap(({ chemin, fichiers }) =>
      fichiers
        .filter(({ nom }) => estPython(nom))
        .map(({ nom, contenu }) => ({ chemin: `${chemin}/${nom}`, nom, contenu, fichiers })),
    ),
    exterieurs,
    cas: CAS,
    fautes: glisserFautes(projets, api).slice(0, nbFautes),
    raisons: depots.flatMap(({ depot, signales }) =>
      signales.map((s) => ({ depot: basename(depot), ...s })),
    ),
  };
}

async function principal(args) {
  const valeur = (nom) => (args.includes(nom) ? args[args.indexOf(nom) + 1] : undefined);
  const corpus = await lireCorpus({
    sansReseau: args.includes('--sans-reseau'),
    nbFautes: valeur('--fautes') && Number(valeur('--fautes')),
  });
  const worker = await readFile(join(EDITEUR, 'public/pyright/pyright.worker.js'));
  const notre = { demarrer: dansNode, poids: gzipSync(worker, { level: 9 }).length };
  const reference = await mesurer(notre, corpus);
  const chemin = valeur('--adaptateur');
  const mesure = chemin
    ? await mesurer(await import(pathToFileURL(resolve(chemin)).href), corpus)
    : reference;
  const conditions = juger(mesure, reference);
  for (const { dit, mesure: m, reference: r, tenue } of conditions)
    console.log(`${tenue ? 'yes' : 'NO '}  ${dit.padEnd(44)} ${m.padEnd(16)} editor: ${r}`);
  console.log(
    `     an answer, half of the time: ${mesure.mediane} ms, editor: ${reference.mediane} ms`,
  );
  for (const liste of [mesure.justes, mesure.exterieurs, mesure.ecriture])
    for (const fautif of liste.fautifs.slice(0, 40)) console.log(`     ${fautif}`);
  process.exitCode = conditions.every(({ tenue }) => tenue) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await principal(process.argv.slice(2));
