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
import { creerNomsInconnus } from '../src/nomsInconnus/nomsInconnus.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { dansNode } from '../src/verification/banc.mjs';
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
const DUREE_MAX = 2000; // the page gives up then

// Why a program of someone else is reported though nothing is wrong with the checker, or null.
function raisonDe(chemin, raisons) {
  const [depot] = chemin.split('/');
  const dedans = chemin.slice(depot.length + 1);
  return raisons.find((r) => r.depot === depot && new RegExp(r.fichiers).test(dedans)) ?? null;
}

const dire = (chemin, noms) => `${chemin}: ${noms ? noms.join(' ') : 'no answer'}`;

// corpus: { lue, types, justes, exterieurs, cas, fautes, raisons }. lue: api.json; justes, exterieurs: [{ nom,
//   contenu, fichiers, chemin }]; cas: those of cas.mjs; fautes: see fautes.mjs; raisons: those of
//   programmes-exterieurs.json, [{ depot, fichiers, noms, raison }]. noms: those that may be
//   reported there, besides those that the checker of the editor reports.
// In the measure, exterieurs: { lus, fautifs, excuses, douteux }. excuses: how many files are
//   reported for a known reason; douteux: { path: names }, to compare (inattendus).
export async function mesurer({ demarrer, poids }, corpus) {
  const { duProgramme } = creerNomsInconnus(corpus.lue);
  const pannes = new Set();
  const noter = (erreur) => {
    pannes.add(erreur?.message ?? String(erreur));
    throw erreur;
  };
  // The page says nothing of what goes wrong; here, it helps.
  function demarrerEtNoter(options) {
    try {
      const { preparer, analyser, arreter } = demarrer(options);
      return {
        preparer: async () => preparer().catch(noter),
        analyser: async (demande) => analyser(demande).catch(noter),
        arreter,
      };
    } catch (erreur) {
      return noter(erreur);
    }
  }
  const moteur = creerMoteurDeVerification({
    demarrer: demarrerEtNoter,
    lireTypes: async () => corpus.types,
    // More than the page: what is slow is counted, not given up.
    delaiMs: 60_000,
  });
  const durees = [];
  async function analyser({ nom, contenu, fichiers }) {
    const depart = performance.now();
    const constats = await moteur.analyser({ nom, contenu, fichiers });
    durees.push(performance.now() - depart);
    return constats;
  }
  const nomsDe = (programme, constats) => [
    ...new Set(duProgramme(constats, programme).map(({ nom }) => nom)),
  ];
  const estDEcriture = ({ sorte }) => !DE_NOMS.includes(sorte);

  await analyser({ nom: 'main.py', contenu: 'print(1)\n', fichiers: [] });
  const [chargement] = durees.splice(0);

  const justes = { lus: corpus.justes.length, fautifs: [] };
  for (const programme of corpus.justes) {
    const constats = await analyser(programme);
    const trouves = constats && [
      ...nomsDe(programme, constats),
      ...constats.filter(estDEcriture).map(({ sorte }) => sorte),
    ];
    if (trouves?.length !== 0) justes.fautifs.push(dire(programme.chemin, trouves));
  }

  const exterieurs = { lus: corpus.exterieurs.length, fautifs: [], excuses: 0, douteux: {} };
  for (const programme of corpus.exterieurs) {
    const { chemin } = programme;
    const constats = await analyser(programme);
    const noms = constats && nomsDe(programme, constats);
    if (noms?.length === 0) continue;
    const raison = raisonDe(chemin, corpus.raisons);
    if (!noms || !raison) {
      exterieurs.fautifs.push(dire(chemin, noms));
      continue;
    }
    exterieurs.excuses += 1;
    const autres = noms.filter((nom) => !raison.noms?.includes(nom));
    if (autres.length > 0) exterieurs.douteux[chemin] = autres;
  }

  const ecriture = { total: corpus.cas.length, vues: 0, bien: 0, fautifs: [] };
  for (const [marque, cause, detail] of corpus.cas) {
    const contenu = marque.replace(/[‹›]/g, '');
    const constats = await analyser({ nom: 'main.py', contenu, fichiers: [] });
    if (constats?.some(estDEcriture)) ecriture.vues += 1;
    const { ecriture: lue } = traduire(contenu, constats ?? [], 'main.py');
    const attendue = cause && [cause, detail, marque.indexOf('‹'), marque.indexOf('›') - 1];
    const trouvee = lue && [lue.cause, lue.detail, lue.de, lue.a];
    if (constats && JSON.stringify(trouvee) === JSON.stringify(attendue)) ecriture.bien += 1;
    else ecriture.fautifs.push(`${JSON.stringify(marque)}: ${trouvee?.join(' ') ?? 'nothing'}`);
  }

  const fautes = { total: corpus.fautes.length, vues: 0 };
  for (const { fichier, contenu, fichiers, mis, de } of corpus.fautes) {
    const demande = { nom: fichier, contenu, fichiers };
    const constats = (await analyser(demande)) ?? [];
    const vue = duProgramme(constats, demande).some(
      (n) => n.nom === mis && n.de === de && n.a === de + mis.length,
    );
    if (vue) fautes.vues += 1;
  }
  moteur.arreter();
  const types = gzipSync(JSON.stringify(corpus.types), { level: 9 }).length;
  durees.sort((x, y) => x - y);
  return {
    justes,
    exterieurs,
    ecriture,
    fautes,
    poids: poids ? poids + types : null,
    chargement: Math.round(chargement),
    mediane: Math.round(durees[durees.length >> 1]),
    lente: Math.round(durees.at(-1)),
    pannes: [...pannes],
  };
}

// The programs of others that are reported and should not be: without a known reason, or with
// names that the checker of the editor does not report there.
export function inattendus({ exterieurs }, reference) {
  const connus = reference.exterieurs.douteux;
  return [
    ...exterieurs.fautifs,
    ...Object.entries(exterieurs.douteux).flatMap(([chemin, noms]) => {
      const nouveaux = noms.filter((nom) => !connus[chemin]?.includes(nom));
      return nouveaux.length > 0 ? [dire(chemin, nouveaux)] : [];
    }),
  ];
}

// The conditions, [{ cle, dit, mesure, reference, tenue }]. reference: the measure of the checker
// of the editor, on the same programs.
export function juger(mesure, reference) {
  // [cle, what it says, its number, what the number may be, how it is shown]
  const lignes = [
    [
      'justes',
      'our correct programs reported: 0',
      (m) => m.justes.fautifs.length,
      (n) => n === 0 && mesure.justes.lus > 0,
      (n, m) => `${n} of ${m.justes.lus}`,
    ],
    [
      'exterieurs',
      'those of others, without a known reason: 0',
      (m) => inattendus(m, reference).length,
      (n) => n === 0,
      (n, m) => `${n} of ${m.exterieurs.lus} (known: ${m.exterieurs.excuses})`,
    ],
    [
      'ecriture',
      'mistakes of writing seen: as many',
      (m) => m.ecriture.vues,
      (n, attendu) => n > 0 && n >= attendu,
      (n, m) => `${n} of ${m.ecriture.total}`,
    ],
    [
      'explications',
      'and well explained: 95 %',
      (m) => m.ecriture.bien,
      (n, attendu) => n > 0 && n >= PART_MIN * attendu,
      (n, m) => `${n} of ${m.ecriture.total}`,
    ],
    [
      'fautes',
      'misspelt names seen: 95 %',
      (m) => m.fautes.vues,
      (n, attendu) => n > 0 && n >= PART_MIN * attendu,
      (n, m) => `${n} of ${m.fautes.total}`,
    ],
    [
      'poids',
      'compressed: under 1 MB',
      (m) => m.poids,
      (n) => n !== null && n <= POIDS_MAX,
      (n) => (n === null ? 'not given' : `${Math.round(n / 1000)} kB`),
    ],
    [
      'duree',
      'the slowest answer, here: under 2 s',
      (m) => m.lente,
      (n) => n <= DUREE_MAX,
      (n) => `${n} ms`,
    ],
  ];
  return lignes
    .filter(([cle]) => cle !== 'exterieurs' || mesure.exterieurs.lus > 0)
    .map(([cle, dit, lire, accepte, montrer]) => ({
      cle,
      dit,
      tenue: accepte(lire(mesure), lire(reference)),
      mesure: montrer(lire(mesure), mesure),
      reference: montrer(lire(reference), reference),
    }));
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
  const lue = await lireJson('public/reference/api.json');
  const projets = await lireExemples();
  const depots = await lireJson('scripts/programmes-exterieurs.json');
  const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
  const exterieurs = [];
  for (const depot of sansReseau ? [] : depots)
    exterieurs.push(...(await lireDepot(depot, compiler)));
  return {
    lue,
    types: await lireJson('public/pyright/types.json'),
    justes: projets.flatMap(({ chemin, fichiers }) =>
      fichiers
        .filter(({ nom }) => estPython(nom))
        .map(({ nom, contenu }) => ({ chemin: `${chemin}/${nom}`, nom, contenu, fichiers })),
    ),
    exterieurs,
    cas: CAS,
    fautes: glisserFautes(projets, completerApi(lue)).slice(0, nbFautes),
    raisons: depots.flatMap(({ depot, signales }) =>
      signales.map((s) => ({ depot: basename(depot), ...s })),
    ),
  };
}

async function principal(args) {
  const valeur = (nom) => (args.includes(nom) ? (args[args.indexOf(nom) + 1] ?? '') : undefined);
  const chemin = valeur('--adaptateur');
  if (chemin === '' || chemin?.startsWith('--')) {
    console.error('--adaptateur <module>');
    process.exitCode = 2;
    return;
  }
  const corpus = await lireCorpus({
    sansReseau: args.includes('--sans-reseau'),
    nbFautes: valeur('--fautes') && Number(valeur('--fautes')),
  });
  const worker = await readFile(join(EDITEUR, 'public/pyright/pyright.worker.js'));
  const notre = { demarrer: dansNode, poids: gzipSync(worker, { level: 9 }).length };
  const reference = await mesurer(notre, corpus);
  const mesure = chemin
    ? await mesurer(await import(pathToFileURL(resolve(chemin)).href), corpus)
    : reference;
  const conditions = juger(mesure, reference);
  for (const { dit, mesure: m, reference: r, tenue } of conditions)
    console.log(`${tenue ? 'yes' : 'NO '}  ${dit.padEnd(44)} ${m.padEnd(26)} editor: ${r}`);
  if (corpus.exterieurs.length === 0) console.log('     those of others: not checked');
  const temps = ({ chargement, mediane }) => `ready ${chargement} ms, then ${mediane} ms`;
  console.log(`     ${temps(mesure)}, half of the time; editor: ${temps(reference)}`);
  const listes = [
    mesure.pannes,
    mesure.justes.fautifs,
    inattendus(mesure, reference),
    mesure.ecriture.fautifs,
  ];
  for (const liste of listes) for (const ligne of liste.slice(0, 40)) console.log(`     ${ligne}`);
  process.exitCode = conditions.every(({ tenue }) => tenue) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await principal(process.argv.slice(2));
