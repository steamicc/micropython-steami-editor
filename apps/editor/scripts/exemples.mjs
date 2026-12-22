// Builds the catalogue of examples of the editor from the release of
// steamicc/micropython-steami-sample pinned in epinglage/exemples.json, and puts
// it in public/exemples/ (not versioned, .gitignore):
// - index.json: what the list and the preview show (title, description, hardware,
//   group, link to the wiki), without the code;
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

// --- Groups ------------------------------------------------------------------

// "Pour commencer" is a selection (DEBUT), not a group.
export const GROUPES = [
  { cle: 'bases', nom: 'Bases de Python' },
  { cle: 'io', nom: 'LED, boutons et son' },
  { cle: 'ecran', nom: 'Écran' },
  { cle: 'capteurs', nom: 'Capteurs' },
  { cle: 'projets', nom: 'Petits projets' },
  { cle: 'activites', nom: 'Activités et jeux' },
  { cle: 'radio', nom: 'Radio et Bluetooth' },
  { cle: 'jacdac', nom: 'Modules Jacdac' },
  { cle: 'robot', nom: 'Servomoteur et robot' },
  { cle: 'inovmicro', nom: 'Fiches I-Novmicro' },
  { cle: 'cyber', nom: 'Kit cybersécurité' },
  { cle: 'stockage', nom: 'Fichiers et réglages' },
  { cle: 'avance', nom: 'Aller plus loin' },
];

export const DEBUT = [
  'io/led',
  'io/lire-boutons',
  'io/jouer-son',
  'ecran/premier-programme',
  'ecran/montre',
  'distance/mesure',
  'mouvement/imu',
  'environnement/meteo',
];

const DOSSIERS_ECRAN = ['ecran', 'gc9a01', 'ssd1327', 'steami-screen', 'steami-board'];
const DOSSIERS_CAPTEURS = new Set(
  `environnement lumiere distance mouvement boussole microphone batterie bme280 wsen-hids
   wsen-pads apds9960 vl53l1x ism330dl lis2mdl bq27441 imp34dt05`.split(/\s+/),
);
const DOSSIERS_ANCIENS = ['apds9960', 'lumiere', 'wsen-hids', 'wsen-pads', 'ssd1327'];
const AUTRES_DOSSIERS = {
  bases: 'bases',
  projets: 'projets',
  inovmicro: 'inovmicro',
  'kit-cyber': 'cyber',
  stockage: 'stockage',
  'daplink-flash': 'stockage',
};

// The group of an example: its folder first, then the start of its name.
export function groupeExemple(id) {
  const [dossier, nom] = id.split('/');
  if (dossier === 'io' || dossier === 'mcp23009e') return 'io';
  if (DOSSIERS_ECRAN.includes(dossier)) return 'ecran';
  if (DOSSIERS_CAPTEURS.has(dossier)) return 'capteurs';
  if (/^(robot-|pwm-servo)/.test(nom)) return 'robot';
  if (dossier === 'ble' || /^(ble-|radio-|scenario-)/.test(nom)) return 'radio';
  if (dossier === 'activites') return 'activites';
  if (nom.startsWith('jacdac')) return 'jacdac';
  return AUTRES_DOSSIERS[dossier] ?? 'avance';
}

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
  'carte/premier-programme': 'Carte : premier programme en blocs',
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

const NOM_FICHIER = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.py$/;

// What the archive holds, per example: exemples, { [id]: { [file]: string } }, only
// the .py files beside main.py, and declarees, { [id]: [library…] }, from the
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
        f.name.startsWith('examples/') &&
        (f.name.endsWith('.py') || segments.at(-1) === 'package.json')
      );
    },
  });
  const exemples = {};
  const declarees = {};
  for (const [nom, contenu] of Object.entries(fichiers)) {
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
  return { exemples, declarees };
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
  const { exemples: sources, declarees } = lireArchive(archive);
  const exemples = new Map();
  const liste = [];
  for (const id of Object.keys(sources).sort()) {
    const fichiers = sources[id];
    if (!('main.py' in fichiers)) continue;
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
      groupe: groupeExemple(id),
      ...entete,
      fichiers: noms,
      lien: { url, page, site },
      ...(revisions && { revisions }),
      ...(confirmation && { confirmation }),
      ...(essai && { essai }),
    });
    exemples.set(id, { id, fichiers: contenus });
  }

  for (const id of DEBUT) {
    if (!exemples.has(id))
      throw new Error(`${id}: example of the selection missing from the archive`);
  }
  const titres = new Map();
  for (const e of liste) {
    const cle = `${e.groupe}\n${e.titre}`;
    if (titres.has(cle)) {
      throw new Error(`${titres.get(cle)} and ${e.id} have the same title: ${e.titre}`);
    }
    titres.set(cle, e.id);
  }
  const ordre = GROUPES.map((g) => g.cle);
  liste.sort((a, b) => ordre.indexOf(a.groupe) - ordre.indexOf(b.groupe) || (a.id < b.id ? -1 : 1));
  const index = {
    format: FORMAT_INDEX,
    version,
    debut: DEBUT,
    groupes: GROUPES,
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
