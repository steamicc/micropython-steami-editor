// Downloads the MicroPython firmware pinned in epinglage/firmware.json from the
// release of steamicc/micropython-steami-lib, checks its sha256 and puts it in
// public/firmware/, where the site serves it (installation of MicroPython from
// the editor, and the download link for browsers without WebUSB). Run before
// each build: a file already there with the right sha256 is not downloaded
// again. The binary is not versioned (.gitignore).
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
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

// The pinned version, checked: { version, sha256 }.
export function lireEpinglage(json) {
  const { version, sha256 } = json ?? {};
  if (typeof version !== 'string' || !/^v\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`firmware.json: invalid version ${JSON.stringify(version)}`);
  }
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`firmware.json: invalid sha256 ${JSON.stringify(sha256)}`);
  }
  return { version, sha256 };
}

async function lireSiPresent(chemin) {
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

  const url = urlFirmware(version);
  journal(`${nom}: downloading ${url}`);
  const reponse = await recuperer(url);
  if (!reponse.ok) throw new Error(`${url}: HTTP ${reponse.status}`);
  const octets = Buffer.from(await reponse.arrayBuffer());
  const recue = empreinte(octets);
  if (recue !== sha256) {
    throw new Error(`${nom}: sha256 ${recue} differs from the pinned ${sha256}`);
  }
  // Written beside, then renamed: an interrupted build never leaves half a file.
  const provisoire = `${chemin}.part`;
  await writeFile(provisoire, octets);
  await rename(provisoire, chemin);
  journal(`${nom}: ${octets.length} bytes, sha256 checked`);
  return { fichier: chemin, telecharge: true };
}

async function principal() {
  const epinglage = JSON.parse(await readFile(join(RACINE, 'epinglage', 'firmware.json'), 'utf8'));
  await preparerFirmware(epinglage, {
    dossier: join(RACINE, 'public', 'firmware'),
    journal: (ligne) => console.log(`telecharger-firmware: ${ligne}`),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`telecharger-firmware: ${err.message}`);
    process.exit(1);
  });
}
