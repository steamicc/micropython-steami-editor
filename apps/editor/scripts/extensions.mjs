// Puts in public/extensions/ (not versioned, .gitignore) the extensions of the simulator that
// the site offers, from the release of steamicc/steami-simulator-extensions pinned in
// epinglage/extensions.json:
// - index.json: { version, catalogue: [{ id, nom, utile, branchements }] }, which vite.config.mjs
//   gives to the menu;
// - <id>.mjs: the code of each one, read by the page when it is added;
// - interface.json: what the extensions may use, for src/simulateur/contrat.essai.mjs;
// - marque.json: what the folder was built from.
//
// EXTENSIONS_LOCALES=<folder or zip>: a clone of that repository, or an archive that it built,
// instead of the release, for a trial. Refused when CI is set.
//
// --verifier <zip>: reads this archive as a build would, and writes nothing (the robot
// .github/workflows/suivre-extensions.yml, before it pins a release).
import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import {
  BRANCHEMENTS_CONNUS,
  BRANCHEMENTS_DEFAUT,
  CODE_MAX,
} from '../src/simulateur/extensions/controle.mjs';
import {
  dejaLa,
  empreinte,
  empreinteScript,
  lireEpinglage,
  lireSiPresent,
  remplacerDossier,
  telecharger,
  texteJson,
} from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = empreinteScript(fileURLToPath(import.meta.url));
const URL_RELEASES = 'https://github.com/steamicc/steami-simulator-extensions/releases/download';

export const urlExtensions = (version) =>
  `${URL_RELEASES}/${version}/steami-simulator-extensions-${version}.zip`;

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVES = ['index', 'interface', 'marque'];
const LISTE = new Intl.ListFormat('en-GB'); // 1, 2 and 3

function lireUtile(id, { classes = [], fonctions = [], modules = [], parObjet, avec } = {}) {
  for (const noms of [classes, fonctions, modules, avec ?? []]) {
    if (!Array.isArray(noms) || noms.some((nom) => !/^\w+$/.test(nom))) {
      throw new Error('catalogue.json: "utile" holds lists of names');
    }
  }
  if (parObjet !== undefined && parObjet !== true) {
    throw new Error(`catalogue.json: ${id}: "utile.parObjet" is true, or is not there`);
  }
  return {
    ...{ classes, fonctions, modules },
    ...(parObjet && { parObjet }),
    ...(avec && { avec }),
  };
}

// An extension of the interface 1 does not say its connections.
function lireBranchements(id, noms = BRANCHEMENTS_DEFAUT) {
  if (!Array.isArray(noms)) throw new Error(`catalogue.json: ${id}: "branchements" is a list`);
  for (const nom of noms) {
    if (BRANCHEMENTS_CONNUS.includes(nom)) continue;
    throw new Error(
      `catalogue.json: ${id} asks for the connection ${JSON.stringify(nom)}, the editor has ${BRANCHEMENTS_CONNUS.join(', ')}`,
    );
  }
  return noms;
}

// lire(name): the bytes of a file of the archive, or null. versions: of the interface, those that
// the editor has.
// Gives the files of the folder: { name: text }.
export async function construire({ lire, version, versions }) {
  const texte = async (nom) => {
    const octets = await lire(nom);
    if (!octets) throw new Error(`the archive has no ${nom}`);
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  };
  const interfaceLue = JSON.parse(await texte('interface.json'));
  if (!versions.includes(interfaceLue.version)) {
    throw new Error(
      `the extensions of ${version} use the interface ${interfaceLue.version}, the editor has ${LISTE.format(versions.map(String))} (src/simulateur/extensions/harnais.js)`,
    );
  }
  const catalogue = [];
  const fichiers = {};
  for (const { id, nom, utile, branchements } of JSON.parse(await texte('catalogue.json'))) {
    if (!ID.test(id) || RESERVES.includes(id) || `${id}.mjs` in fichiers) {
      throw new Error(`catalogue.json: unexpected id ${JSON.stringify(id)}`);
    }
    if (typeof nom !== 'string' || nom === '') throw new Error(`catalogue.json: ${id} has no name`);
    const code = await texte(`extensions/${id}/extension.mjs`);
    if (Buffer.byteLength(code) > CODE_MAX) throw new Error(`${id}: ${CODE_MAX} bytes at most`);
    catalogue.push({
      ...{ id, nom, utile: lireUtile(id, utile), branchements: lireBranchements(id, branchements) },
    });
    fichiers[`${id}.mjs`] = code;
  }
  return {
    ...fichiers,
    'index.json': texteJson({ version, catalogue }),
    'interface.json': texteJson(interfaceLue),
  };
}

const lireArchive = (octets) => {
  const entrees = unzipSync(octets);
  return async (nom) => (Object.hasOwn(entrees, nom) ? entrees[nom] : null);
};

// The files of EXTENSIONS_LOCALES, null without it. env: process.env.
export async function localesDe(env) {
  const chemin = env.EXTENSIONS_LOCALES;
  if (!chemin) return null;
  if (env.CI)
    throw new Error('EXTENSIONS_LOCALES is for local trials only, refused when CI is set');
  const infos = await stat(chemin).catch(() => null);
  if (!infos) throw new Error(`EXTENSIONS_LOCALES: no folder nor file ${chemin}`);
  return infos.isDirectory()
    ? (nom) => lireSiPresent(join(chemin, nom))
    : lireArchive(await readFile(chemin));
}

export async function lireVersionsInterface() {
  const harnais = await readFile(join(RACINE, 'src/simulateur/extensions/harnais.js'), 'utf8');
  return JSON.parse(/const VERSIONS = (\[[\d, ]+\]);/.exec(harnais)[1]);
}

// Returns { telecharge }. Throws when the download fails, or when the archive is not the pinned
// one or is refused (the folder is left as it was).
export async function preparerExtensions({
  epinglage,
  versions,
  dossier,
  locales = null,
  recuperer = fetch,
  journal = () => {},
  script = SCRIPT,
  ecrire,
}) {
  const poser = async (lire, version, origine) => {
    const fichiers = await construire({ lire, version, versions });
    const marque = texteJson({ marque: empreinte(JSON.stringify(origine)) });
    await remplacerDossier(dossier, { ...fichiers, 'marque.json': marque }, ecrire);
    const { catalogue } = JSON.parse(fichiers['index.json']);
    journal(`extensions ${version}: ${catalogue.map((e) => e.id).join(', ')}`);
  };
  if (locales) {
    // Its version changes with the code: the browser does not keep the one before.
    const { 'index.json': index, ...codes } = await construire({
      ...{ lire: locales, version: '', versions },
    });
    const version = `local-${empreinte(JSON.stringify([index, codes])).slice(0, 8)}`;
    await poser(locales, version, { version });
    return { telecharge: false };
  }
  if (epinglage?.version === null) {
    throw new Error(
      'epinglage/extensions.json names no release of steamicc/steami-simulator-extensions yet: write its version and the sha256 of its archive there, or give a clone of that repository with EXTENSIONS_LOCALES=<folder> for a trial',
    );
  }
  const pin = lireEpinglage(epinglage, 'extensions.json');
  const origine = { ...pin, versions, script };
  const marque = texteJson({ marque: empreinte(JSON.stringify(origine)) });
  const nom = `extensions ${pin.version}`;
  if (await dejaLa(dossier, { 'marque.json': marque })) {
    journal(`${nom}: already there, built from the same pin and script`);
    return { telecharge: false };
  }
  const octets = await telecharger(urlExtensions(pin.version), pin.sha256, nom, {
    recuperer,
    journal,
  });
  await poser(lireArchive(octets), pin.version, origine);
  return { telecharge: true };
}

async function principal() {
  const [option, archive] = process.argv.slice(2);
  if (option === '--verifier') {
    const fichiers = await construire({
      lire: lireArchive(await readFile(archive)),
      ...{ version: archive, versions: await lireVersionsInterface() },
    });
    console.log(`extensions: ${Object.keys(fichiers).join(', ')}`);
    return;
  }
  await preparerExtensions({
    epinglage: JSON.parse(await readFile(join(RACINE, 'epinglage', 'extensions.json'), 'utf8')),
    versions: await lireVersionsInterface(),
    dossier: join(RACINE, 'public', 'extensions'),
    locales: await localesDe(process.env),
    journal: (ligne) => console.log(`extensions: ${ligne}`),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`extensions: ${err.message}`);
    process.exit(1);
  });
}
