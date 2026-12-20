// Runs the examples of the catalogue in the simulator, with the real engine under Node: each
// example that only uses simulated functions plays its scenario (scenarios/<group>.mjs,
// scenario.mjs), from start to end. The others are counted by missing function, to choose
// what to simulate next.
//
//   npm run essai:simulateur [-- --exemples=io/,ecran/ --processus=4]
//
// It needs public/exemples and public/simulateur (npm run build -w apps/editor). The exit code
// is 1 when an example that should run fails or has no scenario, when a scenario names no
// example of the catalogue, or when ECHECS_ATTENDUS is out of date.
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { noeuds } from '../src/reference/programme.mjs';
import { analyserTexte } from '../src/reference/portee.mjs';
import { charger, lancerDansWorker } from '../src/simulateur/banc.mjs';
import { jouer } from './scenario.mjs';
import {
  METHODES_NON_SIMULEES,
  NON_SIMULES,
  moduleNonSimule,
  nomNonSimule,
} from '../src/simulateur/nonSimules.mjs';

const PUBLIC = new URL('../public/', import.meta.url);
const SCENARIOS = new URL('../scenarios/', import.meta.url);
// What a program that no step waits for has, to show an error, after the last step.
const APRES_MS = 200;

// The examples that only use simulated functions and that the simulator cannot run. Their
// error must stay this one.
const ECHECS_ATTENDUS = {
  'avance/duree-boucle': {
    erreur: 'SyntaxError: invalid micropython decorator',
    raison: 'it compares native and viper code, ARM machine code that the engine does not have',
  },
  'ism330dl/maze-game': {
    erreur: 'SyntaxError: invalid micropython decorator',
    raison:
      'it draws with @micropython.native, ARM machine code: step 5 of issue 253 runs it as plain Python',
  },
  'communication/bme280-externe': {
    erreur: 'BME280NotFound: BME280 not found at address 0x77',
    raison: 'it reads a second BME280 wired to the board, the simulated board has its own only',
  },
};

// --- What an example needs -------------------------------------------------------

// The name of what is missing behind a dotted name, or null.
function manquante(chemin, machine) {
  const [module, nom, membre] = chemin.split('.');
  if (module === 'machine') return machine.includes(nom) ? nom : null;
  if (module === 'steami') {
    if (NON_SIMULES.includes(nom)) return nom;
    return nom === 'Steami' ? (METHODES_NON_SIMULEES[membre] ?? null) : null;
  }
  return moduleNonSimule(module);
}

const SEPARATEURS = ['.', ',', '(', ')'];

// The imports of a statement: [{ local, chemin }], the name in the program and the dotted one.
function imports(noeud, lire) {
  const mots = noeuds(noeud, (n) => !n.firstChild && n.name !== 'Comment').map(lire);
  const depuis = mots[0] === 'from';
  const milieu = depuis ? mots.indexOf('import') : 0;
  const module = mots.slice(1, milieu).join('');
  const trouves = depuis ? [{ local: null, chemin: module }] : [];
  for (const partie of mots
    .slice(milieu + 1)
    .join(' ')
    .split(',')) {
    const [nom, alias] = partie.split(' as ').map((m) =>
      m
        .split(' ')
        .filter((x) => x === '.' || !SEPARATEURS.includes(x))
        .join(''),
    );
    if (!nom) continue;
    const chemin = depuis ? `${module}.${nom}` : nom;
    // import a.b gives the name a.
    if (alias || depuis) trouves.push({ local: alias ?? nom, chemin });
    else trouves.push({ local: nom.split('.')[0], chemin: nom.split('.')[0] });
  }
  return trouves;
}

// The dotted names of the modules that a program uses: steami.Steami.vl53l1x.
function nomsUtilises(contenu) {
  const { arbre, lire } = analyserTexte(contenu);
  const liste = noeuds(arbre.topNode, (n) => n.name === 'ImportStatement').flatMap((n) =>
    imports(n, lire),
  );
  const locaux = new Map(liste.map(({ local, chemin }) => [local, chemin]));
  const membres = noeuds(arbre.topNode, (n) => n.name === 'MemberExpression')
    .map((n) => lire(n).split('.'))
    .filter(([premier]) => locaux.has(premier))
    .map(([premier, ...suite]) => [locaux.get(premier), ...suite].join('.'));
  return [...liste.map(({ chemin }) => chemin), ...membres];
}

// The names that the machine.py of the simulator (src/simulateur/python/) refuses.
export function nonSimulesDeMachine(source) {
  const noms = [...source.matchAll(/^\w+ = _NonSimule\("(\w+)"\)$/gm)].map(([, nom]) => nom);
  if (noms.length === 0) throw new Error('machine.py: no _NonSimule("…") found');
  return noms;
}

// fichiers: those of a project, [{ nom, contenu }]; machine: nonSimulesDeMachine().
// Gives the functions that it uses and that are not simulated, sorted.
export function fonctionsManquantes(fichiers, machine) {
  const siens = new Set(fichiers.map(({ nom }) => nom.replace(/\.py$/, '')));
  const noms = fichiers
    .flatMap(({ contenu }) => nomsUtilises(contenu))
    .filter((chemin) => !siens.has(chemin.split('.')[0]))
    .map((chemin) => manquante(chemin, machine));
  return [...new Set(noms.filter(Boolean))].sort();
}

// --- What a run says ---------------------------------------------------------------

// The error of a run, or null. A traceback counts even when the program goes on: that of a
// callback. So does a component that does not answer (E10 of steami): the program goes on with
// a wrong value.
function erreurDe({ raison, texte, panne, scenario }) {
  if (panne) return panne;
  const lignes = texte.split('\n');
  const trace = lignes.findIndex((l) => l.startsWith('Traceback '));
  if (trace >= 0) {
    const erreur = lignes.slice(trace + 1).find((l) => l && !l.startsWith(' '));
    return erreur ?? lignes[trace];
  }
  const absent = lignes.find((l) => l.startsWith('[STeaMi] ') && l.endsWith('(E10)'));
  if (absent) return absent;
  if (raison === 'erreur') return lignes.filter(Boolean).at(-1) ?? 'no message';
  return scenario ?? null;
}

// raison: 'normale', 'erreur', or null when the program still ran; texte: what it printed;
// panne: the error of the worker itself; scenario: what failed in it (jouer()). Gives
// { verdict } with
//   'reussi'; 'echec' and erreur; 'attendu', erreur and raison; 'manque' and nom, a function
//   that fonctionsManquantes() did not see.
export function juger(id, execution) {
  const erreur = erreurDe(execution);
  const attendu = Object.hasOwn(ECHECS_ATTENDUS, id) ? ECHECS_ATTENDUS[id] : null;
  if (attendu && erreur === attendu.erreur) return { verdict: 'attendu', ...attendu };
  if (!erreur) {
    return attendu
      ? { verdict: 'echec', erreur: 'it runs now: take it out of ECHECS_ATTENDUS' }
      : { verdict: 'reussi' };
  }
  const nom = nomNonSimule(erreur.replace(/^OSError: /, ''));
  return nom ? { verdict: 'manque', nom } : { verdict: 'echec', erreur };
}

// --- The report --------------------------------------------------------------------

function parFonction(manques) {
  const fonctions = new Map();
  for (const { id, noms } of manques) {
    for (const nom of noms) {
      if (!fonctions.has(nom)) fonctions.set(nom, { nom, ids: [], seule: 0 });
      const fonction = fonctions.get(nom);
      fonction.ids.push(id);
      if (noms.length === 1) fonction.seule += 1;
    }
  }
  return [...fonctions.values()].sort(
    (a, b) => b.ids.length - a.ids.length || b.seule - a.seule || (a.nom < b.nom ? -1 : 1),
  );
}

// resultats: [{ id, verdict, … }], those of juger() with noms for 'manque', and 'autre' with
// revisions for an example that is not for the V1c.
export function rapport(resultats) {
  const de = (verdict) => resultats.filter((r) => r.verdict === verdict);
  const [echecs, attendus, manques, autres] = ['echec', 'attendu', 'manque', 'autre'].map(de);
  const parties = [
    [
      `${resultats.length} examples: ${de('reussi').length} passed, ${echecs.length} failed, ${attendus.length} failed as expected, ${manques.length} not simulated, ${autres.length} not for the V1c`,
    ],
  ];
  const partie = (titre, lignes) => {
    if (lignes.length > 0) parties.push([titre, ...lignes]);
  };
  partie(
    'Failed:',
    echecs.map((r) => `  ${r.id}: ${r.erreur}`),
  );
  partie(
    'Failed as expected:',
    attendus.map((r) => `  ${r.id}: ${r.erreur} (${r.raison})`),
  );
  partie(
    'Not simulated, by missing function (examples that use it, those that only miss it):',
    parFonction(manques).flatMap(({ nom, ids, seule }) => [
      `  ${nom}: ${ids.length}, ${seule}`,
      `    ${ids.join(', ')}`,
    ]),
  );
  partie(
    'Not for the V1c, not run:',
    autres.map((r) => `  ${r.id} (${r.revisions.join(', ')})`),
  );
  return parties.map((lignes) => `${lignes.join('\n')}\n`).join('\n');
}

// --- The runs ----------------------------------------------------------------------

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Plays a scenario on a program; it stops as soon as the program fails.
async function executer(fichiers, etapes) {
  let banc;
  try {
    banc = await lancerDansWorker(fichiers);
  } catch (err) {
    return { raison: null, texte: '', panne: String(err?.message ?? err) };
  }
  const echoue = (m) => m.type === 'erreur' || (m.type === 'fin' && m.raison === 'erreur');
  let surveiller;
  const panne = new Promise((resoudre) => {
    surveiller = setInterval(() => banc.messages.some(echoue) && resoudre(null), 20);
  });
  let scenario;
  try {
    scenario = await Promise.race([jouer(banc, etapes), panne]);
    if (!scenario) await Promise.race([dormir(APRES_MS), panne]);
  } finally {
    clearInterval(surveiller);
  }
  const fin = banc.messages.find((m) => m.type === 'fin');
  const erreur = banc.messages.find((m) => m.type === 'erreur')?.message;
  await banc.arreter();
  return { raison: fin?.raison ?? null, texte: banc.texte, panne: erreur, scenario };
}

// The scenarios of scenarios/*.mjs: { id: [steps] }.
export async function lireScenarios(dossier = SCENARIOS) {
  const scenarios = {};
  for (const nom of (await readdir(dossier)).filter((n) => n.endsWith('.mjs')).sort()) {
    const { default: siens } = await import(new URL(nom, dossier));
    for (const [id, etapes] of Object.entries(siens)) {
      if (Object.hasOwn(scenarios, id)) throw new Error(`${nom}: ${id} has two scenarios`);
      if (!Array.isArray(etapes) || etapes.length === 0) {
        throw new Error(`${nom}: the scenario of ${id} has no step`);
      }
      scenarios[id] = etapes;
    }
  }
  return scenarios;
}

function lireOptions(args) {
  const options = { exemples: '', processus: '4' };
  for (const arg of args) {
    const [, nom, valeur] = arg.match(/^--(\w+)=(.+)$/) ?? [];
    if (!Object.hasOwn(options, nom ?? '')) throw new Error(`unknown option ${arg}`);
    options[nom] = valeur;
  }
  const processus = Number(options.processus);
  if (!Number.isInteger(processus) || processus < 1) throw new Error('--processus: 1 or more');
  return { debuts: options.exemples.split(','), processus };
}

async function principal() {
  const { debuts, processus } = lireOptions(process.argv.slice(2));
  const lire = async (chemin) =>
    JSON.parse(await readFile(new URL(`exemples/${chemin}.json`, PUBLIC), 'utf8'));
  const machine = nonSimulesDeMachine((await charger()).fichiers['/lib/machine.py']);
  const scenarios = await lireScenarios();

  const debut = performance.now();
  const { version, exemples } = await lire('index');
  const choisis = exemples.filter(({ id }) => debuts.some((d) => id.startsWith(d)));
  if (choisis.length === 0) throw new Error('no such example');
  const resultats = [];
  for (const id of Object.keys(ECHECS_ATTENDUS)) {
    if (!exemples.some((e) => e.id === id)) {
      resultats.push({ id, verdict: 'echec', erreur: 'in ECHECS_ATTENDUS, not in the catalogue' });
    }
  }
  for (const id of Object.keys(scenarios)) {
    if (!exemples.some((e) => e.id === id)) {
      resultats.push({ id, verdict: 'echec', erreur: 'a scenario, not in the catalogue' });
    }
  }

  async function essayer({ id, revisions }) {
    if (revisions) return { id, verdict: 'autre', revisions };
    const { fichiers } = await lire(id);
    const noms = fonctionsManquantes(fichiers, machine);
    if (noms.length > 0) return { id, verdict: 'manque', noms };
    const attendu = Object.hasOwn(ECHECS_ATTENDUS, id);
    if (!attendu && !Object.hasOwn(scenarios, id)) {
      return { id, verdict: 'echec', erreur: 'no scenario in apps/editor/scenarios/' };
    }
    const { nom, ...verdict } = juger(
      id,
      await executer(fichiers, scenarios[id] ?? [{ fin: true }]),
    );
    return { id, ...verdict, ...(nom && { noms: [nom] }) };
  }
  const file = choisis.map((exemple, i) => ({ exemple, i }));
  const ranges = [];
  await Promise.all(
    Array.from({ length: processus }, async () => {
      for (let suivant = file.shift(); suivant; suivant = file.shift()) {
        ranges[suivant.i] = await essayer(suivant.exemple);
      }
    }),
  );
  resultats.push(...ranges);
  console.log(rapport(resultats));
  const duree = ((performance.now() - debut) / 1000).toFixed(0);
  console.log(`examples ${version}, ${duree} s in all`);
  if (resultats.some((r) => r.verdict === 'echec')) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`essai-simulateur: ${err.message}`);
    process.exit(1);
  });
}
