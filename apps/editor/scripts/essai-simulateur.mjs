// Runs the examples of the catalogue in the simulator, with the real engine under Node: each
// example that only uses simulated functions plays its scenario (scenarios/<group>.mjs,
// scenario.mjs), from start to end. The others are counted by missing function, to choose
// what to simulate next.
//
//   npm run essai:simulateur [-- --exemples=io/,ecran/ --processus=4]
//
// It needs public/exemples, public/extensions and public/simulateur (npm run build -w
// apps/editor). The exit code is 1 when an example that should run fails or has no scenario, when
// a scenario names no example of the catalogue, or when ECHECS_ATTENDUS is out of date.
//
// An example that names a Jacdac module that neither kit A nor an extension of the site gives, and
// that has no scenario, is not run: it is listed with its modules. When one that does something
// without them has a scenario, this one says so ({ sans, etapes }, scenario.mjs). Both lists come
// from the program: the day the module exists, the example fails until its scenario uses it.
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { hexDe } from '../src/simulateur/air.mjs';
import { charger, lancerDansWorker, nouvelAir } from '../src/simulateur/banc.mjs';
import { lireProgramme } from '../src/simulateur/capteursUtilises.mjs';
import {
  avecCompagnons,
  classesJacdac,
  classesNommees,
} from '../src/simulateur/extensions/catalogue.mjs';
import { poserAppareil } from '../src/simulateur/extensions/piece.banc.mjs';
import { lireProjet } from '../src/simulateur/lecture.mjs';
import { creerMemoire } from '../src/simulateur/memoire.mjs';
import { creerModulesExternes } from '../src/simulateur/modulesExternes.mjs';
import { EMPLACEMENTS } from '../src/simulateur/puces/jacdac.mjs';
import { MOI, jouer, normaliser } from './scenario.mjs';
import {
  CONNEXIONS,
  CONNEXIONS_AIOBLE,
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
  'communication/bme280-externe': {
    erreur: 'BME280NotFound: BME280 not found at address 0x77',
    raison: 'it reads a second BME280 wired to the board, the simulated board has its own only',
  },
};

// --- What an example needs -------------------------------------------------------

// The name of what is missing behind a dotted name, or null.
function manquante(chemin, machine) {
  const [module, nom] = chemin.split('.');
  if (module === 'machine') return machine.includes(nom) ? nom : null;
  return moduleNonSimule(module);
}

const BLUETOOTH = ['aioble', 'bluetooth', 'ubluetooth'];

// The names that the machine.py of the simulator (src/simulateur/python/) refuses.
export function nonSimulesDeMachine(source) {
  const noms = [...source.matchAll(/^\w+ = _NonSimule\("(\w+)"\)$/gm)].map(([, nom]) => nom);
  if (noms.length === 0) throw new Error('machine.py: no _NonSimule("…") found');
  return noms;
}

// fichiers: those of a project, [{ nom, contenu }]; machine: nonSimulesDeMachine().
// Gives the functions that it uses and that are not simulated, sorted: also the pairing and the
// L2CAP of a program that imports Bluetooth, by their attributes.
export function fonctionsManquantes(fichiers, machine) {
  const siens = new Set(fichiers.map(({ nom }) => nom.replace(/\.py$/, '')));
  const utilises = lireProjet(fichiers);
  const chemins = utilises
    .flatMap((u) => u.chemins)
    .filter((chemin) => !siens.has(chemin.split('.')[0]));
  const noms = chemins.map((chemin) => manquante(chemin, machine));
  if (chemins.some((chemin) => BLUETOOTH.includes(chemin.split('.')[0]))) {
    const connexions = [...CONNEXIONS, ...CONNEXIONS_AIOBLE];
    noms.push(...utilises.flatMap((u) => u.attributs).filter((a) => connexions.includes(a)));
  }
  return [...new Set(noms.filter(Boolean))].sort();
}

// The Jacdac modules that a program names and that nobody can plug here, sorted. fichiersLib: those
// of the library of the simulator, that has a file for each module; catalogue: the extensions.
export function modulesManquants(fichiers, { fichiersLib, catalogue }) {
  const servies = [...EMPLACEMENTS.map(({ genre }) => genre), ...catalogue.flatMap(classesJacdac)];
  const estModule = (nom) =>
    /^[A-Z]/.test(nom) && Object.hasOwn(fichiersLib, `/lib/jacdac_${nom.toLowerCase()}.py`);
  const { jacdac } = lireProgramme(fichiers).noms;
  return jacdac.filter((nom) => estModule(nom) && !servies.includes(nom)).sort();
}

// --- What a run says ---------------------------------------------------------------

// The error of a run, or null. A traceback counts even when the program goes on: that of a
// callback. So does a component that does not answer (E10 of steami), the program goes on with a
// wrong value, and a Power module that is missing (J05 of jacdac), its simulated modules go on.
function erreurDe({ raison, texte, panne, scenario }) {
  if (panne) return panne;
  const lignes = texte.split('\n');
  const trace = lignes.findIndex((l) => l.startsWith('Traceback '));
  if (trace >= 0) {
    const erreur = lignes.slice(trace + 1).find((l) => l && !l.startsWith(' '));
    return erreur ?? lignes[trace];
  }
  const absent = lignes.find((l) => /^\[STeaMi\] .*\((E10|J05)\)$/.test(l));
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

// resultats: [{ id, verdict, … }], those of juger() with noms for 'manque', 'autre' with
// revisions for an example that is not for the V1c, and 'module' with modules for one that waits
// for them. sans: the modules that a scenario does without.
export function rapport(resultats) {
  const de = (verdict) => resultats.filter((r) => r.verdict === verdict);
  const [echecs, attendus, manques, autres, modules] = [
    ...['echec', 'attendu', 'manque', 'autre', 'module'],
  ].map(de);
  const parties = [
    [
      `${resultats.length} examples: ${de('reussi').length} passed, ${echecs.length} failed, ${attendus.length} failed as expected, ${manques.length} not simulated, ${modules.length} without their module, ${autres.length} not for the V1c`,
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
    'Jacdac module not simulated, not run:',
    modules.map((r) => `  ${r.id} (${r.modules.join(', ')})`),
  );
  partie(
    'Passed without a Jacdac module that is not simulated:',
    de('reussi')
      .filter((r) => r.sans?.length)
      .map((r) => `  ${r.id} (${r.sans.join(', ')})`),
  );
  partie(
    'Not for the V1c, not run:',
    autres.map((r) => `  ${r.id} (${r.revisions.join(', ')})`),
  );
  return parties.map((lignes) => `${lignes.join('\n')}\n`).join('\n');
}

// --- The runs ----------------------------------------------------------------------

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// The extensions of a catalogue that bring a Jacdac module that a program names, one for a class, and
// those that go with them (utile.avec).
function extensionsNommees(fichiers, catalogue) {
  const jacdac = avecCompagnons(catalogue, lireProgramme(fichiers).noms.jacdac);
  const servies = new Set();
  return catalogue.filter((entree) => {
    const nouvelles = classesNommees(entree, jacdac).filter((classe) => !servies.has(classe));
    nouvelles.forEach((classe) => servies.add(classe));
    return nouvelles.length > 0;
  });
}

// Plays a scenario on a program, and on the programs of the other boards (cartes) that
// share its air, with the devices that its steps add; it stops as soon as one of them fails.
// The extensions of the site that bring a Jacdac module that a program names are there before it
// starts, for its board only: { ajouter } names the one that is there. lire(id): an example of the
// catalogue. site: the extensions, { catalogue (extensions/catalogue.mjs), lireSite(id) }, the
// published ones without lireSite.
export async function executer(fichiers, { cartes, retards, etapes }, { lire, site }) {
  const programmes = { [MOI]: fichiers };
  for (const [nom, id] of Object.entries(cartes)) programmes[nom] = (await lire(id)).fichiers;
  const venues = Object.fromEntries(
    Object.entries(programmes).map(([nom, f]) => [nom, extensionsNommees(f, site.catalogue)]),
  );
  const autres = site.catalogue.flatMap(classesJacdac);
  const seule =
    Object.keys(cartes).length === 0 && venues[MOI].length === 0 && !etapes.some((e) => e.ajouter);
  const air = seule ? null : nouvelAir();
  const pages = Object.fromEntries(Object.keys(programmes).map((nom) => [nom, creerMemoire()]));
  const externes = Object.fromEntries(
    Object.entries(pages).map(([nom, page]) => [nom, creerModulesExternes({ memoire: page })]),
  );
  const poses = []; // { nom, id, carte, appareil, fermer }
  let fini = false;
  // carte: the board that it is beside.
  async function poser(id, nom, carte) {
    const pose = await poserAppareil(id, {
      ...{ air, adresseCarte: hexDe(pages[carte].adresse), externes: externes[carte] },
      ...{ fichiers: programmes[carte], code: await site.lireSite?.(id) },
    });
    if (fini) pose.fermer();
    else poses.push({ ...pose, nom, id, carte });
    return pose;
  }
  async function ajouter(id, nom) {
    if (!venues[MOI].some((e) => e.id === id)) return poser(id, nom, MOI);
    await lances[MOI];
    return poses.find((pose) => pose.id === id && pose.carte === MOI);
  }

  const bancs = {};
  const lances = Object.fromEntries(
    Object.entries(programmes).map(([nom, f]) => [
      nom,
      dormir(retards[nom] ?? 0)
        .then(() => Promise.all(venues[nom].map((e) => poser(e.id, e.nom, nom))))
        .then(() => lancerDansWorker(f, { air, page: pages[nom], externes: externes[nom], autres }))
        .then((banc) => (bancs[nom] = banc)),
    ]),
  );
  const tous = Promise.all(Object.values(lances));
  const arrete = () => poses.find(({ appareil }) => appareil.arret);
  const arreter = async () => {
    fini = true;
    await Promise.allSettled(Object.values(lances));
    poses.forEach(({ fermer }) => fermer());
    await Promise.all(Object.values(bancs).map((banc) => banc.arreter()));
  };
  const echoue = (m) => m.type === 'erreur' || (m.type === 'fin' && m.raison === 'erreur');
  let surveiller;
  const panne = new Promise((resoudre, rejeter) => {
    tous.catch(rejeter); // a board that could not start, even when no step waits for it
    surveiller = setInterval(
      () =>
        (arrete() || Object.values(bancs).some((banc) => banc.messages.some(echoue))) &&
        resoudre(null),
      20,
    );
  });
  let scenario;
  try {
    scenario = await Promise.race([jouer(lances, etapes, { pages, ajouter }), panne]);
    await tous; // a board that starts after the last step
    if (!scenario) await Promise.race([dormir(APRES_MS), panne]);
  } catch (err) {
    await arreter();
    return { raison: null, texte: '', panne: String(err?.message ?? err) };
  } finally {
    clearInterval(surveiller);
  }
  const bilan = (banc) => ({
    raison: banc.messages.find((m) => m.type === 'fin')?.raison ?? null,
    texte: banc.texte,
    panne: banc.messages.find((m) => m.type === 'erreur')?.message,
  });
  const enPanne = arrete();
  await arreter();
  if (enPanne) {
    const { nom, id, appareil } = enPanne;
    const { cause, detail } = appareil.arret;
    return { ...bilan(bancs[MOI]), panne: `device ${nom} (${id}): ${detail ?? cause}` };
  }
  // The error of another board is told with its name.
  for (const nom of Object.keys(cartes)) {
    const erreur = erreurDe(bilan(bancs[nom]));
    if (erreur) return { ...bilan(bancs[MOI]), panne: `board ${nom} (${cartes[nom]}): ${erreur}` };
  }
  return { ...bilan(bancs[MOI]), scenario };
}

// The scenarios of scenarios/*.mjs: { id: [steps] or { cartes, etapes } } (scenario.mjs).
export async function lireScenarios(dossier = SCENARIOS) {
  const scenarios = {};
  for (const nom of (await readdir(dossier)).filter((n) => n.endsWith('.mjs')).sort()) {
    const { default: siens } = await import(new URL(nom, dossier));
    for (const [id, scenario] of Object.entries(siens)) {
      if (Object.hasOwn(scenarios, id)) throw new Error(`${nom}: ${id} has two scenarios`);
      try {
        normaliser(scenario);
      } catch (err) {
        throw new Error(`${nom}: ${id}: ${err.message}`);
      }
      scenarios[id] = scenario;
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
  const fichiersLib = (await charger()).fichiers;
  const machine = nonSimulesDeMachine(fichiersLib['/lib/machine.py']);
  const scenarios = await lireScenarios();
  const site = JSON.parse(await readFile(new URL('extensions/index.json', PUBLIC), 'utf8'));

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
  const connu = (id) => exemples.some((e) => e.id === id);
  for (const [id, scenario] of Object.entries(scenarios)) {
    if (!connu(id)) {
      resultats.push({ id, verdict: 'echec', erreur: 'a scenario, not in the catalogue' });
    }
    for (const autre of Object.values(normaliser(scenario).cartes)) {
      if (!connu(autre)) {
        resultats.push({ id, verdict: 'echec', erreur: `${autre}: a board, not in the catalogue` });
      }
    }
  }

  async function essayer({ id, revisions }) {
    if (revisions) return { id, verdict: 'autre', revisions };
    const { fichiers } = await lire(id);
    const noms = fonctionsManquantes(fichiers, machine);
    if (noms.length > 0) return { id, verdict: 'manque', noms };
    const attendu = Object.hasOwn(ECHECS_ATTENDUS, id);
    const modules = modulesManquants(fichiers, { fichiersLib, catalogue: site.catalogue });
    if (!attendu && !Object.hasOwn(scenarios, id)) {
      if (modules.length > 0) return { id, verdict: 'module', modules };
      return { id, verdict: 'echec', erreur: 'no scenario in apps/editor/scenarios/' };
    }
    const scenario = normaliser(scenarios[id] ?? [{ fin: true }]);
    const { sans } = scenario;
    const venu = sans.find((module) => !modules.includes(module));
    if (venu) {
      const erreur = `its scenario does without ${venu}, that is simulated now or not named`;
      return { id, verdict: 'echec', erreur };
    }
    const { nom, ...verdict } = juger(id, await executer(fichiers, scenario, { lire, site }));
    return { id, sans, ...verdict, ...(nom && { noms: [nom] }) };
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
