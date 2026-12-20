// Runs the examples of the catalogue in the simulator, with the real engine under Node: each
// example that only uses simulated functions, for 3 s. The others are counted by
// missing function, to choose what to simulate next.
//
//   npm run essai:simulateur [-- --exemples=io/,ecran/ --processus=4]
//
// It needs public/exemples and public/simulateur (npm run build -w apps/editor). The exit code
// is 1 when an example that should run fails, or when ECHECS_ATTENDUS is out of date.
// Nobody presses the buttons and the sensors keep their first values: an example that still
// runs after 3 s has shown that it starts, not that all of it works.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { noeuds } from '../src/reference/programme.mjs';
import { analyserTexte } from '../src/reference/portee.mjs';
import { NON_SIMULES, nomNonSimule } from '../src/simulateur/nonSimules.mjs';

const PUBLIC = new URL('../public/', import.meta.url);
const DUREE_MS = 3000;

// The examples that only use simulated functions and that the simulator cannot run. Their
// error must stay this one.
const ECHECS_ATTENDUS = {
  'avance/duree-boucle': {
    erreur: 'SyntaxError: invalid micropython decorator',
    raison: 'it compares native and viper code, ARM machine code that the engine does not have',
  },
  'communication/bme280-externe': {
    erreur: 'BME280NotFound: BME280 not found at address 0x77',
    raison: 'it reads a second BME280 wired to the board, the simulated board has its own only',
  },
};

// --- What an example needs -------------------------------------------------------

// What NON_SIMULES does not name: a program that uses these drivers gets no answer of their
// chip, or no module. Each one counts for the function that it gives.
const PILOTES = {
  vl53l1x: 'Distance',
  bq27441: 'Battery',
  ism330dl: 'Accelerometer',
  lis2mdl: 'Magnetometer',
  im34dt05: 'Microphone',
  imp34dt05: 'Microphone',
  daplink_flash: 'UsbFile',
  // The settings kept by the DAPLink chip.
  daplink_bridge: 'config',
  config: 'config',
  steami_config: 'config',
  aioble: 'bluetooth',
  bluetooth: 'bluetooth',
  pyb: 'pyb',
};

// The name of what is missing behind a dotted name, or null.
function manquante(chemin, machine) {
  const [module, nom, membre] = chemin.split('.');
  if (module === 'machine') return machine.includes(nom) ? nom : null;
  if (module === 'steami') {
    // Not in NON_SIMULES, but it reads the distance sensor, which the V1c has.
    if (nom === 'Proximity' || NON_SIMULES.includes(nom)) return nom;
    return nom === 'Steami' ? (PILOTES[membre] ?? null) : null;
  }
  if (/^jacdac(_|$)/.test(module)) return 'jacdac';
  return PILOTES[module] ?? null;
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
function erreurDe({ raison, texte, panne }) {
  if (panne) return panne;
  const lignes = texte.split('\n');
  const trace = lignes.findIndex((l) => l.startsWith('Traceback '));
  if (trace >= 0) {
    const erreur = lignes.slice(trace + 1).find((l) => l && !l.startsWith(' '));
    return erreur ?? lignes[trace];
  }
  const absent = lignes.find((l) => l.startsWith('[STeaMi] ') && l.endsWith('(E10)'));
  if (absent) return absent;
  return raison === 'erreur' ? (lignes.filter(Boolean).at(-1) ?? 'no message') : null;
}

// raison: 'normale', 'erreur', or null when the program still ran; texte: what it printed;
// panne: the error of the worker itself. Gives { verdict } with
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

async function executer(lancerDansWorker, fichiers) {
  const projet = Object.fromEntries(fichiers.map(({ nom, contenu }) => [nom, contenu]));
  let banc;
  try {
    banc = await lancerDansWorker(projet);
  } catch (err) {
    return { raison: null, texte: '', panne: String(err?.message ?? err) };
  }
  let minuterie;
  const delai = new Promise((resoudre) => (minuterie = setTimeout(resoudre, DUREE_MS, null)));
  const fin = await Promise.race([banc.attendreFin(), delai]);
  clearTimeout(minuterie);
  const panne = banc.messages.find((m) => m.type === 'erreur')?.message;
  await banc.arreter();
  return { raison: fin?.raison ?? null, texte: banc.texte, panne };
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
  // Here: banc.mjs ends the process without public/simulateur/, which the tests do not have.
  const { charger, lancerDansWorker } = await import('../src/simulateur/banc.mjs');
  const lire = async (chemin) =>
    JSON.parse(await readFile(new URL(`exemples/${chemin}.json`, PUBLIC), 'utf8'));
  const machine = nonSimulesDeMachine((await charger()).fichiers['/lib/machine.py']);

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

  async function essayer({ id, revisions }) {
    if (revisions) return { id, verdict: 'autre', revisions };
    const { fichiers } = await lire(id);
    const noms = fonctionsManquantes(fichiers, machine);
    if (noms.length > 0) return { id, verdict: 'manque', noms };
    const { nom, ...verdict } = juger(id, await executer(lancerDansWorker, fichiers));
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
  console.log(`examples ${version}, ${DUREE_MS / 1000} s each, ${duree} s in all`);
  if (resultats.some((r) => r.verdict === 'echec')) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`essai-simulateur: ${err.message}`);
    process.exit(1);
  });
}
