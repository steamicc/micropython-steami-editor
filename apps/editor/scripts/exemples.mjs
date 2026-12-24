// Builds the catalogue of examples of the editor from the release of
// steamicc/micropython-steami-sample pinned in epinglage/exemples.json, and puts
// it in public/exemples/ (not versioned, .gitignore):
// - index.json: what the list and the preview show (title, description, hardware,
//   group, link to the wiki), without the code, in the order of the file classement.json of
//   the release;
// - <page>/<example>.json: { id, fichiers: [{ nom, contenu }] }, main.py first,
//   read when an example is opened;
// - marque.json: what the folder was built from (see preparerExemples).
// The links come from epinglage/pages-exemples.json (scripts/pages-exemples.mjs).
// Like the firmware, the folder is replaced as a whole and is not rebuilt when it
// is already right: `npm run dev` and `npm run build` work offline then.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { bibliothequesDuProjet } from '../src/carte/bibliotheques.mjs';
import { FORMAT_INDEX, indexValide } from '../src/exemples/catalogue.mjs';
import { estDemarrage } from '../src/projet/projet.mjs';
import { dependancesDeclarees } from './bibliotheques.mjs';
import { ID, SITE_WIKI, URL_WIKI } from './pages-exemples.mjs';
import {
  dejaLa,
  empreinte,
  empreinteScript,
  lireEpinglage,
  remplacerDossier,
  telecharger,
  texteJson,
} from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const URL_RELEASES = 'https://github.com/steamicc/micropython-steami-sample/releases/download';

export function urlExemples(version) {
  return `${URL_RELEASES}/${version}/steami-micropython-exemples-${version}.zip`;
}

// --- Components ----------------------------------------------------------------

// What the list can be filtered by, in the order of the menu: a key, the name shown, then
// what a program imports from steami, the modules that it imports, and the drivers that it
// asks for (Steami.vl53l1x()).
const COMPOSANTS = [
  ['ecran', 'Écran', ['Screen'], ['steami_screen', 'gc9a01', 'ssd1327']],
  ['led', 'LED', ['Led']],
  ['boutons', 'Boutons', ['Buttons'], ['mcp23009e'], ['mcp23009e']],
  ['son', 'Buzzer et microphone', ['tone', 'Microphone'], ['im34dt05'], ['imp34dt05']],
  ['distance', 'Distance', ['Distance', 'Proximity'], ['vl53l1x'], ['vl53l1x']],
  ['mouvement', 'Mouvement', ['Accelerometer', 'Gyroscope'], ['ism330dl'], ['ism330dl']],
  ['boussole', 'Boussole', ['Compass', 'Magnetometer'], ['lis2mdl'], ['lis2mdl']],
  [
    'environnement',
    'Température, humidité, pression',
    ['Temperature', 'Humidity', 'Pressure'],
    ['bme280', 'wsen_hids', 'wsen_pads'],
    ['bme280', 'wsen_hids', 'wsen_pads'],
  ],
  ['lumiere', 'Lumière et gestes', ['Light', 'Color', 'Gesture'], ['apds9960'], ['apds9960']],
  ['batterie', 'Batterie', ['Battery'], ['bq27441'], ['bq27441']],
  ['radio', 'Radio et Bluetooth', ['Radio'], ['aioble', 'bluetooth', 'xiaomi_ble']],
  ['broches', 'Broches et pads', ['Pad'], ['servo', 'ks4034f']],
  ['fichiers', 'Fichier du disque USB', ['UsbFile'], ['daplink_flash']],
  ['jacdac', 'Modules Jacdac', [], ['jacdac']],
];

const IMPORT =
  /^[ \t]*(?:from[ \t]+(\w+)[\w.]*[ \t]+import[ \t]+(\([^)]*\)|.*)|import[ \t]+(.*))$/gm;
// What a program uses by its pins: those of the board by their names, those of the edge
// connector, or a function of machine that only serves the latter.
const PAR_BROCHES = {
  led: /\bPin\(\s*['"]LED_/,
  boutons: /\bPin\(\s*['"]\w+_BUTTON['"]/,
  broches: /\bPin\(\s*['"]P\d+['"]|\b(?:ADC|PWM|SPI)\(|\bI2C\(\s*['"]I2CEXT['"]/,
};

// The keys of COMPOSANTS that a program uses: what it imports, the drivers that it asks
// Steami for, its pins. fichiers: [{ contenu }].
export function composantsDe(fichiers) {
  const modules = new Set();
  const noms = new Set();
  const pilotes = new Set();
  const parBroches = new Set();
  for (const { contenu } of fichiers) {
    // Without its docstring nor its comments. A # in a text cuts its line: no harm here.
    const code = contenu.replace(/^(\s*(?:#.*\n\s*)*)"""[\s\S]*?"""/, '$1').replace(/#.*/g, '');
    for (const [, module, liste, directs] of code.matchAll(IMPORT)) {
      for (const m of module ? [module] : directs.split(','))
        modules.add(m.trim().split(/[ .]/)[0]);
      if (module === 'steami') for (const n of liste.match(/\w+/g) ?? []) noms.add(n);
    }
    for (const [, pilote] of code.matchAll(/\bSteami\.(\w+)\(/g)) pilotes.add(pilote);
    for (const [cle, motif] of Object.entries(PAR_BROCHES)) {
      if (motif.test(code)) parBroches.add(cle);
    }
  }
  return COMPOSANTS.filter(
    ([cle, , siens, sesModules = [], sesPilotes = []]) =>
      siens.some((n) => noms.has(n)) ||
      sesModules.some((m) => modules.has(m)) ||
      sesPilotes.some((q) => pilotes.has(q)) ||
      parBroches.has(cle),
  ).map(([cle]) => cle);
}

const DOSSIERS_ANCIENS = ['apds9960', 'lumiere', 'wsen-hids', 'wsen-pads', 'ssd1327'];

// The boards of an example that is not for the V1c, or null: one revision when its
// name says so, V1a and V1b when it uses a component that the V1c does not have.
function revisionsExemple(id) {
  const seule = id.match(/-v1([ab])$/);
  if (seule) return [`V1${seule[1]}`];
  return DOSSIERS_ANCIENS.includes(id.split('/')[0]) ? ['V1a', 'V1b'] : null;
}

// --- Header of a program -----------------------------------------------------

const normaliser = (texte) => texte.split(/\s+/).filter(Boolean).join(' ');

// The paragraphs of the docstring (first statement of main.py), on one line each.
function paragraphes(source) {
  const debut = source.match(/^(?:[ \t]*(?:#[^\n]*)?\r?\n)*[ \t]*"""/);
  if (!debut) return [];
  const reste = source.slice(debut[0].length);
  const fin = reste.indexOf('"""');
  if (fin < 0) return [];
  return reste
    .slice(0, fin)
    .split(/\r?\n[ \t]*\r?\n/)
    .map(normaliser)
    .filter(Boolean);
}

// Titles that the rule below would make vague, or that name the theme of their
// own group: within a group a title says what the program does, not the topic.
const TITRES_PAR_ID = {
  'activites/calibration-verifier-cap': 'Vérifier le cap de la boussole',
  'activites/demo': 'Démo à menus',
  'activites/pwm-servo-sweep': "Balayage d'un servomoteur",
  'avance/timer': 'Exécuter une action à intervalle régulier',
  'batterie/niveau': 'Niveau de la batterie',
  'ble/reference-xiaomi': 'Comparer à un thermo-hygromètre Xiaomi',
  'bme280/weather-station': 'La station météo (BME280)',
  'boussole/cap': 'Rose des vents',
  'boussole/inclinee': 'Boussole avec la carte inclinée',
  'carte/premier-programme': 'Dire bonjour et afficher la température',
  'communication/jacdac': 'Tester le connecteur',
  'communication/jacdac-aimant': "Capteur d'aimant (Magnet Sensor)",
  'communication/jacdac-anneau': 'Anneau de LED (RGB Ring)',
  'communication/jacdac-boite-rythmes': 'Boîte à rythmes',
  'communication/jacdac-bouton': 'Bouton carré (Keycap Button)',
  'communication/jacdac-bouton-rotatif': 'Bouton rotatif (Rotary Button)',
  'communication/jacdac-chasse-tresor': 'Chasse au trésor',
  'communication/jacdac-coffre-fort': 'Coffre-fort à code secret',
  'communication/jacdac-course': 'Course à deux joueurs',
  'communication/jacdac-curseur': 'Curseur et anneau de LED',
  'communication/jacdac-deux-boutons': 'Deux boutons à la fois',
  'communication/jacdac-lampe-animee': 'Lampe animée',
  'communication/jacdac-lumiere': 'Capteur de lumière (Light Sensor)',
  'communication/jacdac-lumiere-anneau': 'Capteur de lumière et anneau de LED',
  'communication/jacdac-melangeur': 'Mélangeur de couleurs',
  'communication/jacdac-modules': 'Lister les modules branchés',
  'communication/jacdac-partition': 'Composer une partition à deux mains',
  'communication/jacdac-plug-and-play': 'Brancher des modules à chaud',
  'communication/jacdac-pong': 'Pong',
  'communication/jacdac-pong-duel': 'Pong à deux',
  'communication/jacdac-pong-moities': 'Pong, chacun sa moitié',
  'communication/jacdac-pong-rond': 'Pong circulaire',
  'communication/jacdac-roue-chance': 'Roue de la chance',
  'communication/jacdac-simon': 'Simon, le jeu de mémoire',
  'communication/jacdac-telecran': 'Télécran',
  'communication/jacdac-theremine': 'Thérémine',
  'communication/jacdac-un-deux-trois-soleil': '1, 2, 3, soleil',
  'communication/jacdac-vote': 'Vote de la classe',
  'distance/mesure': 'Mesurer une distance',
  'distance/proximite': 'Détecter un objet proche',
  'ecran/premier-programme': "Premier programme avec l'écran",
  'environnement/meteo': 'Température, humidité, pression et altitude',
  'environnement/rosee': 'Point de rosée',
  'ism330dl/spirit-level': 'Le niveau à bulle',
  'lumiere/gestes': 'Reconnaître des gestes',
  'microphone/claquements': 'Compter les claquements',
  'microphone/echantillons': 'Les échantillons du microphone',
  'microphone/frequence': "La fréquence dominante d'un son",
  'microphone/niveau': 'Niveau sonore',
  'vl53l1x/parking-sensor': 'Le radar de recul',
};

// The prefix of "Carte : …" titles is kept, which would be vague without it.
const garderPrefixe = (id) => id.startsWith('carte/');

function titreDe(premier, id) {
  if (id in TITRES_PAR_ID) return TITRES_PAR_ID[id];
  let titre = premier.replace(/\.+$/, '');
  const activite = titre.match(/^Activité « (.+?) »/);
  if (activite) {
    titre = activite[1];
  } else if (titre.includes(' : ') && !titre.startsWith('Kit') && !garderPrefixe(id)) {
    titre = titre.slice(titre.indexOf(' : ') + 3);
  }
  titre = titre
    .replace(' (programme en blocs Vittascience)', '')
    .replace(/^Kit cybersécurité(?:, | : )/, '')
    .replaceAll('`', '');
  return titre.charAt(0).toUpperCase() + titre.slice(1);
}

const HORS_DESCRIPTION = /^(?:Matériel|Lancer|Firmware|Selon|D'après)/;

// { titre, description, materiel } of the docstring. id: the example, which
// is looked up in the table of titles. titre is '' without a docstring.
export function lireEnTete(source, id) {
  const [premier, ...autres] = paragraphes(source);
  if (premier === undefined) return { titre: '', description: '', materiel: '' };
  const materiel = autres.find((p) => p.startsWith('Matériel'));
  const description = autres.find((p) => !HORS_DESCRIPTION.test(p));
  return {
    titre: titreDe(premier, id),
    description: (description ?? '').replaceAll('`', '').replace(' (Ctrl-C pour arrêter)', ''),
    materiel: (materiel ?? '').replace(/^Matériel\s*:\s*/, '').replaceAll('`', ''),
  };
}

// The highest firmware that the docstring asks for (« Firmware STeaMi MicroPython
// vX.Y.Z ou plus récent »), or null.
function firmwareDemande(source) {
  const texte = paragraphes(source).join('\n');
  const versions = [...texte.matchAll(/Firmware STeaMi MicroPython (v\d+\.\d+\.\d+)/g)];
  return (
    versions
      .map((m) => m[1])
      .sort(comparerVersions)
      .at(-1) ?? null
  );
}

// Two versions vX.Y.Z, for sort().
function comparerVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.slice(1).split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

// --- Catalogue ---------------------------------------------------------------

const LIEN_ACCUEIL = { url: URL_WIKI, page: 'MicroPython', site: SITE_WIKI };

const CLASSEMENT = 'classement.json';
const NOM_FICHIER = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.py$/;

// Where each example goes: the file classement.json of the archive, which the CI of the sample
// checks. Returns { entrees, groupes, places }: places maps the id of each example that the
// lists hold, in their order, then of each variant that the archive holds, to { groupe,
// varianteDe?, aAjouter? }.
function lireClassement(octets, connus) {
  if (!octets) throw new Error('classement.json is missing from the archive');
  const places = new Map();
  const entrees = [];
  const groupes = [];
  try {
    const { entrees: lues, variantes, materiel } = JSON.parse(strFromU8(octets));
    const placer = (id, place, principal = id) => {
      const aAjouter = materiel[principal];
      places.set(id, { ...place, ...(aAjouter && { aAjouter }) });
    };
    for (const { cle: entree, nom, rubriques } of lues) {
      entrees.push({ cle: entree, nom });
      for (const { cle, nom: nomGroupe, niveau, programmes } of rubriques) {
        groupes.push({ cle, nom: nomGroupe, entree, niveau });
        for (const id of programmes) placer(id, { groupe: cle });
      }
    }
    for (const [id, principal] of Object.entries(variantes)) {
      // The variants of arduino-steami-sample are not in this archive.
      if (!connus.has(id)) continue;
      const place = places.get(principal);
      if (!place) throw new Error(`${id} is a variant of ${principal}, which is in no list`);
      placer(id, { groupe: place.groupe, varianteDe: principal }, principal);
    }
  } catch (err) {
    throw new Error(`classement.json of the archive cannot be read: ${err.message}`);
  }
  for (const id of places.keys()) {
    if (!connus.has(id)) throw new Error(`${id}: in classement.json, but not in the archive`);
  }
  for (const id of connus) {
    if (!places.has(id)) throw new Error(`${id}: has no place in classement.json`);
  }
  return { entrees, groupes, places };
}

// What the archive holds, per example: exemples, { [id]: { [file]: string } }, only
// the .py files beside main.py, declarees, { [id]: [library…] }, from the
// package.json there, which is left out of the files. Everything outside examples/
// is left out; a path that leaves examples/<page>/<example>/ is an error.
function lireArchive(octets) {
  const fichiers = unzipSync(octets, {
    filter: (f) => {
      const segments = f.name.split('/');
      if (f.name.startsWith('/') || f.name.includes('\\') || segments.includes('..')) {
        throw new Error(`unexpected path in the archive: ${f.name}`);
      }
      return (
        f.name === CLASSEMENT ||
        (f.name.startsWith('examples/') &&
          (f.name.endsWith('.py') || segments.at(-1) === 'package.json'))
      );
    },
  });
  const exemples = {};
  const declarees = {};
  const { [CLASSEMENT]: classement, ...reste } = fichiers;
  for (const [nom, contenu] of Object.entries(reste)) {
    const segments = nom.split('/');
    if (segments.length !== 4) throw new Error(`unexpected path in the archive: ${nom}`);
    const id = `${segments[1]}/${segments[2]}`;
    if (!ID.test(id)) throw new Error(`invalid example id ${JSON.stringify(id)} (${nom})`);
    if (segments[3] === 'package.json') {
      declarees[id] = dependancesDeclarees(strFromU8(contenu), id);
      continue;
    }
    if (!NOM_FICHIER.test(segments[3])) {
      throw new Error(`invalid file name in the archive: ${nom}`);
    }
    if (estDemarrage(segments[3])) {
      throw new Error(`boot.py is not allowed in a project of the editor: ${nom}`);
    }
    if (segments[3] === 'main-vittascience.py') continue;
    (exemples[id] ??= {})[segments[3]] = strFromU8(contenu);
  }
  return { exemples, declarees, classement };
}

// The editor installs what a program imports, and the others (mpremote mip) what it
// declares: the same libraries, or one of them misses some.
function verifierBibliotheques(id, fichiers, declarees, bibliotheques) {
  const importees = bibliothequesDuProjet({ fichiers }, bibliotheques);
  const liste = (noms) => [...noms].sort().join(', ') || 'none';
  if (liste(importees) !== liste(declarees)) {
    throw new Error(
      `${id}: imports ${liste(importees)} of the libraries served, but its package.json declares ${liste(declarees)}`,
    );
  }
}

// archive: the bytes of the zip; pages: { [id]: { url, page, site, confirmation?,
// essai? } } (pages-exemples.json); firmware: the version that the editor installs,
// which must be enough for every example; bibliotheques: the index of the libraries
// served (public/bibliotheques/index.json). Returns { index, exemples }: exemples maps
// each id to { id, fichiers: [{ nom, contenu }] }.
export function construireCatalogue({ archive, pages, version, firmware, bibliotheques }) {
  const { exemples: sources, declarees, classement } = lireArchive(archive);
  const connus = new Set(Object.keys(sources).filter((id) => 'main.py' in sources[id]));
  const { entrees, groupes, places } = lireClassement(classement, connus);
  const exemples = new Map();
  const liste = [];
  for (const [id, place] of places) {
    const fichiers = sources[id];
    const entete = lireEnTete(fichiers['main.py'], id);
    if (!entete.titre) throw new Error(`${id}: no docstring in main.py`);
    const demande = firmwareDemande(fichiers['main.py']);
    if (demande && comparerVersions(demande, firmware) > 0) {
      throw new Error(
        `${id}: needs the firmware ${demande}, newer than the pinned ${firmware} (epinglage/firmware.json)`,
      );
    }
    const noms = [
      'main.py',
      ...Object.keys(fichiers)
        .filter((n) => n !== 'main.py')
        .sort(),
    ];
    const contenus = noms.map((nom) => ({ nom, contenu: fichiers[nom] }));
    verifierBibliotheques(id, contenus, declarees[id] ?? [], bibliotheques);
    const { url, page, site, confirmation, essai } = pages[id] ?? LIEN_ACCUEIL;
    const revisions = revisionsExemple(id);
    liste.push({
      id,
      ...place,
      ...entete,
      composants: composantsDe(contenus),
      fichiers: noms,
      lien: { url, page, site },
      ...(revisions && { revisions }),
      ...(confirmation && { confirmation }),
      ...(essai && { essai }),
    });
    exemples.set(id, { id, fichiers: contenus });
  }

  const titres = new Map();
  // A variant only shows next to the example that it is close to, or in a search.
  for (const e of liste.filter(({ varianteDe }) => !varianteDe)) {
    const cle = `${e.groupe}\n${e.titre}`;
    if (titres.has(cle)) {
      throw new Error(`${titres.get(cle)} and ${e.id} have the same title: ${e.titre}`);
    }
    titres.set(cle, e.id);
  }
  const index = {
    format: FORMAT_INDEX,
    version,
    entrees,
    groupes,
    composants: COMPOSANTS.map(([cle, nom]) => ({ cle, nom })),
    exemples: liste,
  };
  if (!indexValide(index)) {
    throw new Error('the editor would refuse this index (src/exemples/catalogue.mjs)');
  }
  return { index, exemples };
}

// --- The folder --------------------------------------------------------------

const SCRIPT = empreinteScript(fileURLToPath(import.meta.url));

const json = (valeur) => JSON.stringify(valeur);

// Puts the catalogue of the pinned release in dossier. The folder says what it
// was built from (marque.json: the pins, pages, libraries and script, hashed
// together), so it is rebuilt, and the archive downloaded, only when one of them changed.
// Returns { telecharge }. Throws when the download fails, when the sha256
// differs or when the archive is refused (the folder is left as it was).
export async function preparerExemples({
  epinglage,
  firmware,
  bibliotheques,
  pages,
  dossier,
  recuperer = fetch,
  journal = () => {},
  script = SCRIPT,
  ecrire,
}) {
  const pin = lireEpinglage(epinglage, 'exemples.json');
  const { version: installe } = lireEpinglage(firmware);
  const nom = `examples ${pin.version}`;
  const marque = texteJson({
    marque: empreinte(json({ ...pin, firmware: installe, bibliotheques, pages, script })),
  });
  if (await dejaLa(dossier, { 'marque.json': marque })) {
    journal(`${nom}: already there, built from the same pins, pages and script`);
    return { telecharge: false };
  }
  const octets = await telecharger(urlExemples(pin.version), pin.sha256, nom, {
    recuperer,
    journal,
  });
  const { index, exemples } = construireCatalogue({
    archive: octets,
    pages,
    version: pin.version,
    firmware: installe,
    bibliotheques,
  });
  const fichiers = { 'index.json': `${json(index)}\n`, 'marque.json': marque };
  for (const [id, exemple] of exemples) fichiers[`${id}.json`] = `${json(exemple)}\n`;
  await remplacerDossier(dossier, fichiers, ecrire);
  journal(`${nom}: ${index.exemples.length} examples, sha256 checked`);
  return { telecharge: true };
}

async function lireJson(nom) {
  return JSON.parse(await readFile(join(RACINE, 'epinglage', nom), 'utf8'));
}

async function principal() {
  await preparerExemples({
    epinglage: await lireJson('exemples.json'),
    firmware: await lireJson('firmware.json'),
    // Written just before (scripts/bibliotheques.mjs).
    bibliotheques: JSON.parse(
      await readFile(join(RACINE, 'public', 'bibliotheques', 'index.json'), 'utf8'),
    ),
    pages: await lireJson('pages-exemples.json'),
    dossier: join(RACINE, 'public', 'exemples'),
    journal: (ligne) => console.log(`exemples: ${ligne}`),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`exemples: ${err.message}`);
    process.exit(1);
  });
}
