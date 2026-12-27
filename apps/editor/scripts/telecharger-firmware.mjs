// Downloads the files pinned in epinglage/, checks their sha256 and puts them in
// public/, where the site serves them. Run before each build: files already
// there and right are not downloaded again. None is versioned (.gitignore).
// - firmware.json: the MicroPython firmware of the release of
//   steamicc/micropython-steami-lib -> public/firmware/ (installation of
//   MicroPython from the editor, download link for browsers without WebUSB);
// - daplink.json: the DAPLink of the release of steamicc/DAPLink ->
//   public/daplink/{firmware.bin,firmware.json};
// - pile-radio.json: the radio stack of DapLink-EasyFlash ->
//   public/pile-radio/{operateur.hex,installation.hex,index.json}, installation.hex
//   being wb55_operator_no_end.hex followed by the stack, and index.json carrying
//   its sha256 (sha256Installation).
// firmware.json, daplink.json and pile-radio.json are copies of the pins of wiki_steami
// (.github/workflows/suivre-epinglages-wiki.yml), and the served files have the
// formats of the wiki (scripts/fetch-firmwares.sh there), which the package reads
// (pile-radio.mjs: index.json; lireFirmwareEpingle: firmware.json).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

export const URL_RELEASES = 'https://github.com/steamicc/micropython-steami-lib/releases/download';

// Name of the .bin attached to the release of the library.
export function nomFirmware(version) {
  return `steami-micropython-firmware-${version}.bin`;
}

export function urlFirmware(version) {
  return `${URL_RELEASES}/${version}/${nomFirmware(version)}`;
}

export function empreinte(octets) {
  return createHash('sha256').update(octets).digest('hex');
}

// The pinned version, checked: { version, sha256 }. nom: the file, for the errors.
export function lireEpinglage(json, nom = 'firmware.json') {
  const { version, sha256 } = json ?? {};
  if (typeof version !== 'string' || !/^v\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`${nom}: invalid version ${JSON.stringify(version)}`);
  }
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`${nom}: invalid sha256 ${JSON.stringify(sha256)}`);
  }
  return { version, sha256 };
}

export async function lireSiPresent(chemin) {
  try {
    return await readFile(chemin);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

// Puts the pinned firmware in dossier. Returns { fichier, telecharge }. Throws
// when the download fails or when the sha256 differs (nothing is written).
// Other files of the folder (an older firmware) are removed, so that the site
// only serves the pinned one.
export async function preparerFirmware(
  epinglage,
  { dossier, recuperer = fetch, journal = () => {} },
) {
  const { version, sha256 } = lireEpinglage(epinglage);
  const nom = nomFirmware(version);
  const chemin = join(dossier, nom);
  await mkdir(dossier, { recursive: true });

  for (const autre of await readdir(dossier)) {
    if (autre !== nom) await rm(join(dossier, autre), { recursive: true, force: true });
  }

  const present = await lireSiPresent(chemin);
  if (present && empreinte(present) === sha256) {
    journal(`${nom}: already there, sha256 checked`);
    return { fichier: chemin, telecharge: false };
  }

  const octets = await telecharger(urlFirmware(version), sha256, nom, { recuperer, journal });
  // Written beside, then renamed: an interrupted build never leaves half a file.
  const provisoire = `${chemin}.part`;
  await writeFile(provisoire, octets);
  await rename(provisoire, chemin);
  journal(`${nom}: ${octets.length} bytes, sha256 checked`);
  return { fichier: chemin, telecharge: true };
}

const SHA256 = /^[0-9a-f]{64}$/;

// --- DAPLink -----------------------------------------------------------------

export const URL_DAPLINK = 'https://github.com/steamicc/DAPLink/releases/download';

export function urlDaplink(release) {
  return `${URL_DAPLINK}/${release}/stm32f103xb_steami32_if_crc.bin`;
}

// daplink.json, checked: { release, sha256 }. A release is AAAA-MM-JJ.N.
export function lireEpinglageDaplink(json) {
  const { release, sha256 } = json ?? {};
  if (typeof release !== 'string' || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) {
    throw new Error(`daplink.json: invalid release ${JSON.stringify(release)}`);
  }
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) {
    throw new Error(`daplink.json: invalid sha256 ${JSON.stringify(sha256)}`);
  }
  return { release, sha256 };
}

// The DAPLink as the board gives it (command 0x9F): numero after the last dot,
// date = the release without it and without dashes.
function versionDaplink(release) {
  const point = release.lastIndexOf('.');
  return {
    release,
    numero: Number(release.slice(point + 1)),
    date: Number(release.slice(0, point).replaceAll('-', '')),
  };
}

// firmware.json served beside the .bin: the format of the wiki and of the
// Dockerfile of the Codespace.
export function firmwareDaplink({ release, sha256 }, taille) {
  return { ...versionDaplink(release), taille, sha256 };
}

// --- Radio stack -------------------------------------------------------------

export const URL_PILE = 'https://raw.githubusercontent.com/steamicc/DapLink-EasyFlash';
const OPERATEUR = 'wb55_operator.hex';
const OPERATEUR_SANS_FIN = 'wb55_operator_no_end.hex';
const FICHIER_PILE = 'stm32wb5xxG_BLE_HCILayer_fw.hex';
const FICHIERS_PILE = [OPERATEUR, OPERATEUR_SANS_FIN, FICHIER_PILE];

export function urlPile(release, nom) {
  return `${URL_PILE}/${release}/wireless_stack/${nom}`;
}

// pile-radio.json, checked: { release, version, secteurs, fichiers }.
export function lireEpinglagePile(json) {
  const { release, version, secteurs, fichiers } = json ?? {};
  if (typeof release !== 'string' || !/^v\d+(\.\d+)*$/.test(release)) {
    throw new Error(`pile-radio.json: invalid release ${JSON.stringify(release)}`);
  }
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`pile-radio.json: invalid version ${JSON.stringify(version)}`);
  }
  if (!Number.isInteger(secteurs) || secteurs <= 0) {
    throw new Error(`pile-radio.json: invalid secteurs ${JSON.stringify(secteurs)}`);
  }
  for (const nom of FICHIERS_PILE) {
    const sha256 = fichiers?.[nom];
    if (typeof sha256 !== 'string' || !SHA256.test(sha256)) {
      throw new Error(`pile-radio.json: invalid sha256 for ${nom} ${JSON.stringify(sha256)}`);
    }
  }
  return {
    release,
    version,
    secteurs,
    fichiers: Object.fromEntries(FICHIERS_PILE.map((nom) => [nom, fichiers[nom]])),
  };
}

// index.json served beside the .hex: the keys of the wiki (lirePileEpinglee).
export function indexPile({ release, version, secteurs }, sha256Installation) {
  return { release, pile: 'BLE HCI Layer', version, secteurs, sha256Installation };
}

// --- Folders replaced as a whole ---------------------------------------------

// A 503 of GitHub can last longer than a few seconds: 2, 4, 8, 16, then 32 s between two tries.
const ESSAIS = 6;
const ATTENTE_MS = 2000;
const patienter = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The kept downloads: the folder named by TELECHARGEMENTS, none without it. The CI keeps it from
// one run to the next, so that a build does not depend on a hundred answers of GitHub. A file is
// named by its address, which always holds a version, a tag or a commit: what it gives does not
// change. The date of a file is the one of its last use: the CI removes the old ones.
const nomGarde = (url) => empreinte(url);

// Only for the real network: the tests give a fake one, whose answers must never be kept there.
const RESEAU = fetch;
const reserveDe = (recuperer) => (recuperer === RESEAU ? process.env.TELECHARGEMENTS : undefined);

async function lireGarde(reserve, url, sha256) {
  if (!reserve) return null;
  const chemin = join(reserve, nomGarde(url));
  const octets = await lireSiPresent(chemin);
  if (!octets || (sha256 && empreinte(octets) !== sha256)) return null;
  const maintenant = new Date();
  await utimes(chemin, maintenant, maintenant);
  return octets;
}

async function garder(reserve, url, octets) {
  if (!reserve) return;
  await mkdir(reserve, { recursive: true });
  const chemin = join(reserve, nomGarde(url));
  // Written beside, then renamed: two builds may share the folder.
  const provisoire = `${chemin}.${process.pid}.part`;
  await writeFile(provisoire, octets);
  await rename(provisoire, chemin);
}

// The bytes at this address, kept or downloaded. nom: what is downloaded, for the journal. Asked
// again when the network, or the server, fails: often for a moment only. sha256: the pinned one,
// when there is one; other bytes are an error, and are never kept.
export async function lireOctets(
  url,
  nom,
  { recuperer, journal, attendre = patienter, reserve = reserveDe(recuperer) },
  sha256 = null,
) {
  const garde = await lireGarde(reserve, url, sha256);
  if (garde) {
    journal(`${nom}: from the kept downloads`);
    return garde;
  }
  const octets = await demander(url, nom, { recuperer, journal, attendre });
  const recue = empreinte(octets);
  if (sha256 && recue !== sha256) {
    throw new Error(`${nom}: sha256 ${recue} differs from the pinned ${sha256}`);
  }
  await garder(reserve, url, octets);
  return octets;
}

async function demander(url, nom, { recuperer, journal, attendre }) {
  journal(`${nom}: downloading ${url}`);
  for (let essai = 1; ; essai += 1) {
    let definitif = false;
    try {
      const reponse = await recuperer(url);
      if (reponse.ok) return Buffer.from(await reponse.arrayBuffer());
      definitif = reponse.status < 500;
      throw Object.assign(new Error(`${url}: HTTP ${reponse.status}`), { statut: reponse.status });
    } catch (erreur) {
      if (definitif || essai === ESSAIS) throw erreur;
      journal(`${nom}: ${erreur.message}, asked again`);
      await attendre(ATTENTE_MS * 2 ** (essai - 1));
    }
  }
}

export const telecharger = (url, sha256, nom, options) => lireOctets(url, nom, options, sha256);

// Hash of a script and of the files that it imports itself: the output depends on
// their rules and constants, not only on the pin. Not further: the texts of the
// interface, imported by these files, change nothing here.
export function empreinteScript(chemin) {
  const source = readFileSync(chemin);
  const importes = [...source.toString().matchAll(/^(?:import\b.*|\}) from '(\.[^']+)';$/gm)];
  const autres = importes.map((m) => empreinte(readFileSync(join(dirname(chemin), m[1]))));
  return empreinte([empreinte(source), ...autres].join('\n'));
}

export const texteJson = (valeur) => `${JSON.stringify(valeur, null, 2)}\n`;

// The folder already holds these files, byte for byte: { name: Buffer | string }.
export async function dejaLa(dossier, attendus) {
  for (const [nom, contenu] of Object.entries(attendus)) {
    const present = await lireSiPresent(join(dossier, nom));
    if (!present || !present.equals(Buffer.from(contenu))) return false;
  }
  return true;
}

// Writes the files { name: Buffer | string } (names may hold folders) in a
// folder beside, then puts it in the place of dossier: an error never leaves
// half a folder, nor the folder beside (also in .gitignore, for a build killed
// meanwhile). ecrire: writeFile, injectable for the tests.
export async function remplacerDossier(dossier, fichiers, ecrire = writeFile) {
  const provisoire = `${dossier}.part`;
  await rm(provisoire, { recursive: true, force: true });
  try {
    await mkdir(provisoire, { recursive: true });
    for (const [nom, contenu] of Object.entries(fichiers)) {
      await mkdir(dirname(join(provisoire, nom)), { recursive: true });
      await ecrire(join(provisoire, nom), contenu);
    }
  } catch (err) {
    await rm(provisoire, { recursive: true, force: true });
    throw err;
  }
  await rm(dossier, { recursive: true, force: true });
  await rename(provisoire, dossier);
}

// installation.hex is made of the pinned wb55_operator_no_end.hex followed by
// the pinned stack: some start of an Intel HEX record (':') splits it into two
// parts with the pinned sha256. The hash of the first part grows record by
// record (one pass over the file).
export function installationConforme(octets, fichiers) {
  const premiere = createHash('sha256');
  let debut = 0;
  for (let i = 1; i < octets.length; i++) {
    if (octets[i] !== 0x3a) continue;
    premiere.update(octets.subarray(debut, i));
    debut = i;
    if (premiere.copy().digest('hex') === fichiers[OPERATEUR_SANS_FIN]) {
      return empreinte(octets.subarray(i)) === fichiers[FICHIER_PILE];
    }
  }
  return false;
}

// Puts the pinned DAPLink in dossier: firmware.bin and firmware.json. Returns
// { telecharge }. Throws when the download fails or when the sha256 differs
// (nothing is written).
export async function preparerDaplink(
  epinglage,
  { dossier, recuperer = fetch, journal = () => {}, ecrire },
) {
  const pin = lireEpinglageDaplink(epinglage);
  const nom = `DAPLink ${pin.release}`;
  const present = await lireSiPresent(join(dossier, 'firmware.bin'));
  if (
    present &&
    empreinte(present) === pin.sha256 &&
    (await dejaLa(dossier, { 'firmware.json': texteJson(firmwareDaplink(pin, present.length)) }))
  ) {
    journal(`${nom}: already there, sha256 checked`);
    return { telecharge: false };
  }
  const octets = await telecharger(urlDaplink(pin.release), pin.sha256, nom, {
    recuperer,
    journal,
  });
  await remplacerDossier(
    dossier,
    {
      'firmware.bin': octets,
      'firmware.json': texteJson(firmwareDaplink(pin, octets.length)),
    },
    ecrire,
  );
  journal(`${nom}: ${octets.length} bytes, sha256 checked`);
  return { telecharge: true };
}

// Puts the pinned radio stack in dossier: operateur.hex, installation.hex and
// index.json. Returns { telecharge }. Throws when a download fails or when a
// sha256 differs (nothing is written).
export async function preparerPileRadio(
  epinglage,
  { dossier, recuperer = fetch, journal = () => {}, ecrire },
) {
  const pin = lireEpinglagePile(epinglage);
  const nom = `radio stack ${pin.release}`;
  const operateur = await lireSiPresent(join(dossier, 'operateur.hex'));
  const installation = await lireSiPresent(join(dossier, 'installation.hex'));
  if (
    operateur &&
    installation &&
    empreinte(operateur) === pin.fichiers[OPERATEUR] &&
    installationConforme(installation, pin.fichiers) &&
    (await dejaLa(dossier, { 'index.json': texteJson(indexPile(pin, empreinte(installation))) }))
  ) {
    journal(`${nom}: already there, sha256 checked`);
    return { telecharge: false };
  }
  const octets = {};
  for (const fichier of FICHIERS_PILE) {
    octets[fichier] = await telecharger(
      urlPile(pin.release, fichier),
      pin.fichiers[fichier],
      fichier,
      { recuperer, journal },
    );
  }
  const assemblee = Buffer.concat([octets[OPERATEUR_SANS_FIN], octets[FICHIER_PILE]]);
  await remplacerDossier(
    dossier,
    {
      'operateur.hex': octets[OPERATEUR],
      'installation.hex': assemblee,
      'index.json': texteJson(indexPile(pin, empreinte(assemblee))),
    },
    ecrire,
  );
  journal(`${nom}: sha256 checked`);
  return { telecharge: true };
}

// What the page needs of the two pins (vite.config.mjs, __EPINGLES_CARTE__): the
// DAPLink as lireFirmwareEpingle gives it, and the stack as decisionRadio takes it.
export function epinglesCarte({ daplink, pile }) {
  const { version, secteurs } = lireEpinglagePile(pile);
  return {
    daplink: versionDaplink(lireEpinglageDaplink(daplink).release),
    pile: { version, secteurs },
  };
}

async function lireJson(nom) {
  return JSON.parse(await readFile(join(RACINE, 'epinglage', nom), 'utf8'));
}

async function principal() {
  const journal = (ligne) => console.log(`telecharger-firmware: ${ligne}`);
  await preparerFirmware(await lireJson('firmware.json'), {
    dossier: join(RACINE, 'public', 'firmware'),
    journal,
  });
  await preparerDaplink(await lireJson('daplink.json'), {
    dossier: join(RACINE, 'public', 'daplink'),
    journal,
  });
  await preparerPileRadio(await lireJson('pile-radio.json'), {
    dossier: join(RACINE, 'public', 'pile-radio'),
    journal,
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`telecharger-firmware: ${err.message}`);
    process.exit(1);
  });
}
