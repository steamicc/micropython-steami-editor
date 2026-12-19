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
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { ID, SITE_WIKI, URL_WIKI } from './pages-exemples.mjs';
import {
  dejaLa,
  empreinte,
  lireEpinglage as lirePin,
  remplacerDossier,
  telecharger,
  texteJson,
} from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const URL_RELEASES = 'https://github.com/steamicc/micropython-steami-sample/releases/download';

export function urlExemples(version) {
  return `${URL_RELEASES}/${version}/steami-micropython-exemples-${version}.zip`;
}

// exemples.json, checked: { version, sha256 }.
export function lireEpinglage(json, nom = 'exemples.json') {
  return lirePin(json, nom);
}

// --- Groups ------------------------------------------------------------------

// "Pour commencer" is a selection (DEBUT), not a group.
export const GROUPES = [
  { cle: 'io', nom: 'LED, boutons et son' },
  { cle: 'ecran', nom: 'Écran' },
  { cle: 'capteurs', nom: 'Capteurs' },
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

// Written for a component that the V1c board does not have.
const estAncienne = (id) => DOSSIERS_ANCIENS.includes(id.split('/')[0]) || /-v1[ab]$/.test(id);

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

// Titles that the rules below make vague, or that clash with another of their group.
const TITRES_PAR_ID = {
  'activites/calibration-verifier-cap': 'Vérifier le cap de la boussole',
  'ble/reference-xiaomi': 'Comparer à un thermo-hygromètre Xiaomi',
  'boussole/inclinee': 'Boussole : carte tenue inclinée',
  'carte/premier-programme': 'Carte : premier programme en blocs',
  'microphone/frequence': 'Microphone : la fréquence dominante',
};

// A prefix like "Distance : " is kept on a short title of a sensor or of the
// selection, and on those of the folder carte, which would be vague without it.
const garderPrefixe = (id, reste) =>
  id !== 'ecran/montre' &&
  (id.startsWith('carte/') ||
    (reste.length < 18 && (groupeExemple(id) === 'capteurs' || DEBUT.includes(id))));

function titreDe(premier, id) {
  if (id in TITRES_PAR_ID) return TITRES_PAR_ID[id];
  let titre = premier.replace(/\.+$/, '');
  const activite = titre.match(/^Activité « (.+?) »/);
  if (activite) {
    titre = activite[1];
  } else if (titre.includes(' : ') && !titre.startsWith('Kit')) {
    const [prefixe, ...suite] = titre.split(' : ');
    const reste = suite.join(' : ');
    titre = garderPrefixe(id, reste) ? `${prefixe} : ${reste}` : reste;
  }
  titre = titre
    .replace(' (programme en blocs Vittascience)', '')
    .replace(/^Kit cybersécurité(?:, | : )/, '')
    .replaceAll('`', '');
  return titre.charAt(0).toUpperCase() + titre.slice(1);
}

const HORS_DESCRIPTION = /^(?:Matériel|Lancer|Firmware|Selon|D'après)/;

// { titre, description, materiel } of the docstring. id: the example, which
// decides whether a short title keeps its prefix. titre is '' without a docstring.
export function lireEnTete(source, id = '') {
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

// --- Catalogue ---------------------------------------------------------------

const LIEN_ACCUEIL = { url: URL_WIKI, page: 'MicroPython', site: SITE_WIKI };

// What the archive holds, per example: { [id]: { [file]: string } }, only the
// .py files beside main.py. Everything outside examples/ is left out; a path that
// leaves examples/<page>/<example>/ is an error.
function lireArchive(octets) {
  const fichiers = unzipSync(octets, {
    filter: (f) => {
      const segments = f.name.split('/');
      if (f.name.startsWith('/') || f.name.includes('\\') || segments.includes('..')) {
        throw new Error(`unexpected path in the archive: ${f.name}`);
      }
      return f.name.startsWith('examples/') && !f.name.endsWith('/') && f.name.endsWith('.py');
    },
  });
  const exemples = {};
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const segments = nom.split('/');
    if (segments.length !== 4) throw new Error(`unexpected path in the archive: ${nom}`);
    const id = `${segments[1]}/${segments[2]}`;
    if (!ID.test(id)) throw new Error(`invalid example id ${JSON.stringify(id)} (${nom})`);
    if (segments[3] === 'main-vittascience.py') continue;
    (exemples[id] ??= {})[segments[3]] = strFromU8(contenu);
  }
  return exemples;
}

// archive: the bytes of the zip; pages: { [id]: { url, page, site, confirmation?,
// essai? } } (pages-exemples.json). Returns { index, exemples }: exemples maps each
// id to { id, fichiers: [{ nom, contenu }] }.
export function construireCatalogue({ archive, pages, version }) {
  const sources = lireArchive(archive);
  const exemples = new Map();
  const liste = [];
  for (const id of Object.keys(sources).sort()) {
    const fichiers = sources[id];
    if (!('main.py' in fichiers)) continue;
    const entete = lireEnTete(fichiers['main.py'], id);
    if (!entete.titre) throw new Error(`${id}: no docstring in main.py`);
    const noms = [
      'main.py',
      ...Object.keys(fichiers)
        .filter((n) => n !== 'main.py')
        .sort(),
    ];
    const { url, page, site, confirmation, essai } = pages[id] ?? LIEN_ACCUEIL;
    liste.push({
      id,
      groupe: groupeExemple(id),
      ...entete,
      fichiers: noms,
      lien: { url, page, site },
      ...(estAncienne(id) && { ancienne: true }),
      ...(confirmation && { confirmation }),
      ...(essai && { essai }),
    });
    exemples.set(id, { id, fichiers: noms.map((nom) => ({ nom, contenu: fichiers[nom] })) });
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
  return { index: { version, debut: DEBUT, groupes: GROUPES, exemples: liste }, exemples };
}

// --- The folder --------------------------------------------------------------

// Hash of this script: the output depends on its rules, not only on the pin.
const SCRIPT = empreinte(readFileSync(fileURLToPath(import.meta.url)));

const json = (valeur) => JSON.stringify(valeur);

// Puts the catalogue of the pinned release in dossier. The folder says what it
// was built from (marque.json: the pin, pages and script, hashed together), so
// it is rebuilt, and the archive downloaded, only when one of them changed.
// Returns { telecharge }. Throws when the download fails, when the sha256
// differs or when the archive is refused (the folder is left as it was).
export async function preparerExemples({
  epinglage,
  pages,
  dossier,
  recuperer = fetch,
  journal = () => {},
  script = SCRIPT,
  ecrire,
}) {
  const pin = lireEpinglage(epinglage);
  const nom = `examples ${pin.version}`;
  const marque = texteJson({ marque: empreinte(json({ ...pin, pages, script })) });
  if (await dejaLa(dossier, { 'marque.json': marque })) {
    journal(`${nom}: already there, built from the same pin, pages and script`);
    return { telecharge: false };
  }
  const octets = await telecharger(urlExemples(pin.version), pin.sha256, nom, {
    recuperer,
    journal,
  });
  const { index, exemples } = construireCatalogue({ archive: octets, pages, version: pin.version });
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
