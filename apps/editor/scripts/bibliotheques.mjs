// Puts in public/bibliotheques/ (not versioned, .gitignore) the MicroPython
// libraries that a program may need and that are not in the firmware, for the
// editor to install them on the board:
// - index.json: { format, version, bibliotheques: [{ nom, condition?, fichiers:
//   [{ nom, taille, sha256 }] }] } (src/carte/bibliotheques.mjs);
// - <library>/<file>.mpy, or <library>/<package>/<file>.mpy for a driver;
// - marque.json: what the folder was built from.
// The files are those of the release of steamicc/micropython-steami-lib pinned in
// epinglage/firmware.json, compiled for that firmware, never those of the latest
// release. Their sha256 come from the SHA256SUMS of this release, accepted only if
// it holds the pinned sha256 of the firmware. Nothing is written before every
// file is checked, and the folder is replaced as a whole.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FICHIER_BIBLIOTHEQUE,
  FORMAT_BIBLIOTHEQUES,
  indexValide,
} from '../src/carte/bibliotheques.mjs';
import {
  URL_RELEASES,
  dejaLa,
  empreinte,
  empreinteScript,
  lireEpinglage,
  lireOctets,
  lireSiPresent,
  nomFirmware,
  remplacerDossier,
  telecharger,
  texteJson,
} from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

// The libraries offered, the only place that names them: folders of lib/ in
// steamicc/micropython-steami-lib whose .mpy files are attached to its releases.
export const BIBLIOTHEQUES = ['jacdac'];

// The drivers of the V1a and V1b boards (folder of lib/, package name), served with
// the condition 'v1ab' once the pinned release takes them out of the firmware: its
// lib/<folder>/.not-frozen says so. Until then the firmware holds them.
export const PILOTES_V1AB = [
  { dossier: 'apds9960', nom: 'apds9960' },
  { dossier: 'wsen-hids', nom: 'wsen_hids' },
  { dossier: 'wsen-pads', nom: 'wsen_pads' },
];

const URL_DEPOT = 'https://raw.githubusercontent.com/steamicc/micropython-steami-lib';

export const urlPaquet = (version, nom) => `${URL_DEPOT}/${version}/lib/${nom}/package.json`;
export const urlNonGele = (version, dossier) =>
  `${URL_DEPOT}/${version}/lib/${dossier}/.not-frozen`;
export const urlFichier = (version, fichier) => `${URL_RELEASES}/${version}/${fichier}`;

// --- package.json of an example ------------------------------------------------

const SOURCE = 'github:steamicc/micropython-steami-lib/lib/';

// The libraries declared by the package.json beside the main.py of an example, in
// the format of mip: { "deps": [["github:…/lib/<library>", "latest"]] } and nothing
// else. id: the example, for the errors.
export function dependancesDeclarees(texte, id) {
  let json;
  try {
    json = JSON.parse(texte);
  } catch {
    throw new Error(`${id}: package.json is not JSON`);
  }
  const deps = json?.deps;
  if (!Array.isArray(deps) || deps.length === 0 || Object.keys(json).length !== 1) {
    throw new Error(`${id}: package.json must hold a list "deps" and nothing else`);
  }
  const noms = deps.map((dep) => {
    const nom = BIBLIOTHEQUES.find(
      (b) => Array.isArray(dep) && dep.length === 2 && dep[0] === SOURCE + b && dep[1] === 'latest',
    );
    if (!nom) {
      throw new Error(
        `${id}: unknown dependency ${JSON.stringify(dep)} in package.json (served: ${BIBLIOTHEQUES.join(', ')})`,
      );
    }
    return nom;
  });
  if (new Set(noms).size !== noms.length) {
    throw new Error(`${id}: the same dependency twice in package.json`);
  }
  return noms;
}

// --- Files of the release --------------------------------------------------------

// SHA256SUMS as sha256sum writes it: Map of name -> sha256.
function lireSommes(texte) {
  const sommes = new Map();
  for (const ligne of texte.split('\n')) {
    if (ligne === '') continue;
    const m = ligne.match(/^([0-9a-f]{64}) [ *]([A-Za-z0-9_.-]+)$/);
    if (!m) throw new Error(`SHA256SUMS: unexpected line ${JSON.stringify(ligne)}`);
    if (sommes.has(m[2])) throw new Error(`SHA256SUMS: twice the file ${m[2]}`);
    sommes.set(m[2], m[1]);
  }
  return sommes;
}

// The sha256 of every file of the pinned release: { version, sha256 } as
// lireEpinglage gives it, sha256 being the one of the firmware.
export async function sommesDeLaRelease({ version, sha256 }, options) {
  const octets = await lireOctets(urlFichier(version, 'SHA256SUMS'), 'SHA256SUMS', options);
  const sommes = lireSommes(octets.toString('utf8'));
  if (sommes.get(nomFirmware(version)) !== sha256) {
    throw new Error(`SHA256SUMS of ${version}: not the one of the pinned firmware`);
  }
  return sommes;
}

// The names of the files of a library, from its package.json. The addresses beside
// them lead to the latest release: not used. A file of a package folder
// (wsen_pads/device.mpy) is attached to the release under a flat name
// (wsen_pads.device.mpy).
function nomsDuPaquet(texte, bibliotheque) {
  const ou = `lib/${bibliotheque}/package.json`;
  let json;
  try {
    json = JSON.parse(texte);
  } catch {
    throw new Error(`${ou}: not JSON`);
  }
  if (!Array.isArray(json?.urls) || json.urls.length === 0) throw new Error(`${ou}: no files`);
  if (json.deps?.length) throw new Error(`${ou}: "deps" is not supported`);
  const vus = new Set();
  return json.urls.map((entree) => {
    const nom = entree?.[0];
    if (typeof nom !== 'string' || !FICHIER_BIBLIOTHEQUE.test(nom)) {
      throw new Error(`${ou}: invalid file name ${JSON.stringify(nom)}`);
    }
    // The case does not count on the board (FAT).
    if (vus.has(nom.toLowerCase())) throw new Error(`${ou}: twice the file ${nom}`);
    vus.add(nom.toLowerCase());
    return nom;
  });
}

// --- The folder ------------------------------------------------------------------

const SCRIPT = empreinteScript(fileURLToPath(import.meta.url));

// The files of the folder are those of its index, byte for byte.
async function contenuIntact(dossier) {
  try {
    const index = JSON.parse(await readFile(join(dossier, 'index.json'), 'utf8'));
    if (!indexValide(index)) return false;
    for (const { nom, fichiers } of index.bibliotheques) {
      for (const f of fichiers) {
        const octets = await lireSiPresent(join(dossier, nom, f.nom));
        if (!octets || empreinte(octets) !== f.sha256) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

// Whether the pinned release takes a driver out of the firmware: 200 yes, 404 no,
// anything else is an error (a doubt must not drop a driver).
async function horsDuFirmware(version, dossier, recuperer) {
  const url = urlNonGele(version, dossier);
  let reponse;
  try {
    reponse = await recuperer(url);
  } catch (err) {
    throw new Error(`lib/${dossier}/.not-frozen: ${err.message}`);
  }
  if (reponse.status === 404) return false;
  if (reponse.ok) return true;
  throw new Error(`lib/${dossier}/.not-frozen: HTTP ${reponse.status}`);
}

// epinglage: the pinned firmware (firmware.json). Returns { telecharge }. Throws
// when a download fails or when a file is refused (the folder is left as it was).
export async function preparerBibliotheques({
  epinglage,
  dossier,
  recuperer = fetch,
  journal = () => {},
  script = SCRIPT,
  ecrire,
}) {
  const { version, sha256 } = lireEpinglage(epinglage);
  const nom = `libraries ${version}`;
  const marque = texteJson({ marque: empreinte(JSON.stringify({ version, sha256, script })) });
  if ((await dejaLa(dossier, { 'marque.json': marque })) && (await contenuIntact(dossier))) {
    journal(`${nom}: already there, built from the same pin and script, sha256 checked`);
    return { telecharge: false };
  }

  const options = { recuperer, journal };
  const lireTexte = async (url, quoi) => (await lireOctets(url, quoi, options)).toString('utf8');
  const sommes = await sommesDeLaRelease({ version, sha256 }, options);

  const fichiers = {};
  const bibliotheques = [];
  const servies = BIBLIOTHEQUES.map((b) => ({ dossier: b, nom: b }));
  for (const pilote of PILOTES_V1AB) {
    if (await horsDuFirmware(version, pilote.dossier, recuperer)) {
      servies.push({ ...pilote, condition: 'v1ab' });
    }
  }
  for (const { dossier: source, nom: bibliotheque, condition } of servies) {
    const paquet = await lireTexte(urlPaquet(version, source), `lib/${source}/package.json`);
    const liste = [];
    for (const fichier of nomsDuPaquet(paquet, source)) {
      const publie = fichier.replace('/', '.');
      const attendue = sommes.get(publie);
      if (!attendue) throw new Error(`${publie}: not in the SHA256SUMS of ${version}`);
      const octets = await telecharger(urlFichier(version, publie), attendue, publie, options);
      fichiers[`${bibliotheque}/${fichier}`] = octets;
      liste.push({ nom: fichier, taille: octets.length, sha256: attendue });
    }
    bibliotheques.push({ nom: bibliotheque, ...(condition && { condition }), fichiers: liste });
  }
  const index = { format: FORMAT_BIBLIOTHEQUES, version, bibliotheques };
  if (!indexValide(index)) {
    throw new Error('the editor would refuse this index (src/carte/bibliotheques.mjs)');
  }
  await remplacerDossier(
    dossier,
    { 'index.json': texteJson(index), 'marque.json': marque, ...fichiers },
    ecrire,
  );
  journal(`${nom}: ${Object.keys(fichiers).length} files, sha256 checked`);
  return { telecharge: true };
}

async function principal() {
  await preparerBibliotheques({
    epinglage: JSON.parse(await readFile(join(RACINE, 'epinglage', 'firmware.json'), 'utf8')),
    dossier: join(RACINE, 'public', 'bibliotheques'),
    journal: (ligne) => console.log(`bibliotheques: ${ligne}`),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`bibliotheques: ${err.message}`);
    process.exit(1);
  });
}
