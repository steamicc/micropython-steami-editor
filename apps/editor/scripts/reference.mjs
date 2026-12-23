// Puts in public/reference/ (not versioned, .gitignore) the API of the pinned
// firmware, read by the completion, the help and the « Référence » tab
// (src/reference/modele.mjs), and checks our cards against it: the build fails on
// a card, or what we add to its types (types.mjs, python.mjs), that names something this
// firmware does not have.
// - api.json: steami-api-<version>.json of the release of
//   steamicc/micropython-steami-lib pinned in epinglage/firmware.json, as it is. Its
//   sha256 comes from the SHA256SUMS of this release (scripts/bibliotheques.mjs);
// - marque.json: the pin it comes from, and its sha256.
// Usage: node reference.mjs [--api <file>] [--verifier]
// --api checks the cards against this file: nothing is downloaded nor written.
// REFERENCE_API=<file> puts this file in public/reference/ instead of the one of the
// release, to try an API not published yet. It warns, and no GitHub workflow takes it:
// never deploy this build.
// --verifier also asks each page of the wiki that the cards name.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT_API, apiValide } from '../src/reference/modele.mjs';
import { FICHES, PHRASES_COMMUNES } from '../src/reference/phrases.mjs';
import { MODULES } from '../src/reference/python.mjs';
import { PHRASES } from '../src/reference/types.mjs';
import { sommesDeLaRelease, urlFichier } from './bibliotheques.mjs';
import {
  controlerAilleurs,
  controlerPython,
  controlerReference,
  controlerTypes,
} from './controle-reference.mjs';
import { URL_WIKI, verifierPages } from './pages-exemples.mjs';
import {
  empreinte,
  lireEpinglage,
  lireSiPresent,
  remplacerDossier,
  telecharger,
  texteJson,
} from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = join(RACINE, 'public', 'reference');

// The pages of the wiki that the cards use and that no example names.
const AUTRES_PAGES = [`${URL_WIKI}/communication/radio-bluetooth`];

export const nomApi = (version) => `steami-api-${version}.json`;

// The addresses that a card may use, from pages-exemples.json: a page alone, or
// with an anchor that an example uses, or the home page of a group, above them.
export function pagesConnues(exemples) {
  const urls = Object.values(exemples).map((e) => e.url);
  const connues = new Set([...urls, ...AUTRES_PAGES]);
  for (const url of urls) {
    for (let page = url.split('#')[0]; ; page = page.slice(0, page.lastIndexOf('/'))) {
      connues.add(page);
      if (!page.startsWith(`${URL_WIKI}/`)) break;
    }
  }
  return connues;
}

// version: the expected one, or null for any.
function lireApi(octets, version) {
  let api;
  try {
    api = JSON.parse(octets.toString('utf8'));
  } catch {
    throw new Error('API file: not JSON');
  }
  if (api?.format !== FORMAT_API) {
    throw new Error(`API file: format ${api?.format}, ${FORMAT_API} expected`);
  }
  if (version && api.version !== version) {
    throw new Error(`API file: made for ${api.version}, not for ${version}`);
  }
  if (!apiValide(api)) throw new Error('API file: not the expected shape');
  return api;
}

function controler(donnees) {
  const problemes = controlerReference(donnees);
  if (problemes.length > 0) {
    throw new Error(`src/reference/phrases.mjs does not fit the API:\n${problemes.join('\n')}`);
  }
  const faux = controlerTypes(donnees);
  if (faux.length > 0) {
    throw new Error(
      `src/reference/types.mjs or python.mjs does not fit the API:\n${faux.join('\n')}`,
    );
  }
  const noms = [...controlerPython(donnees.api), ...controlerAilleurs(donnees.api)];
  if (noms.length > 0) {
    throw new Error(
      `src/reference/nomsDeLaCarte.mjs does not fit the API (NOMS_DE_PYTHON, AILLEURS):\n${noms.join('\n')}`,
    );
  }
}

// The api.json of the folder when it is the one of this pin, or null.
async function dejaPrise(dossier, { version, sha256 }) {
  const octets = await lireSiPresent(join(dossier, 'api.json'));
  const marque = await lireSiPresent(join(dossier, 'marque.json'));
  if (!octets || !marque) return null;
  const attendue = texteJson({ version, firmware: sha256, api: empreinte(octets) });
  return marque.equals(Buffer.from(attendue)) ? octets : null;
}

// epinglage: the pinned firmware (firmware.json). Returns { telecharge }. Throws
// when the download fails, or when the file or a card is refused (the folder is
// left as it was). The cards are checked each time: they change without the pin.
export async function preparerReference({
  epinglage,
  dossier,
  pages,
  fiches = FICHES,
  communes = PHRASES_COMMUNES,
  phrases = PHRASES,
  resultats = MODULES,
  recuperer = fetch,
  journal = () => {},
  ecrire,
}) {
  const pin = lireEpinglage(epinglage);
  const nom = nomApi(pin.version);
  const present = await dejaPrise(dossier, pin);
  let octets = present;
  if (!present) {
    const options = { recuperer, journal };
    const attendue = (await sommesDeLaRelease(pin, options)).get(nom);
    if (!attendue) throw new Error(`${nom}: not in the SHA256SUMS of ${pin.version}`);
    octets = await telecharger(urlFichier(pin.version, nom), attendue, nom, options);
  }
  controler({ fiches, communes, phrases, resultats, pages, api: lireApi(octets, pin.version) });
  if (!present) {
    const marque = { version: pin.version, firmware: pin.sha256, api: empreinte(octets) };
    await remplacerDossier(
      dossier,
      { 'api.json': octets, 'marque.json': texteJson(marque) },
      ecrire,
    );
  }
  journal(
    `${nom}: ${present ? 'already there, ' : ''}sha256 and ${fiches.length} cards checked, with the types`,
  );
  return { telecharge: !present };
}

// The file of REFERENCE_API. Its mark is not the one of a pin: the next build without the
// variable downloads the right file again.
export async function preparerLocale({
  env,
  dossier,
  pages,
  fiches = FICHES,
  communes = PHRASES_COMMUNES,
  phrases = PHRASES,
  resultats = MODULES,
  avertir = console.warn,
}) {
  const chemin = env.REFERENCE_API;
  if (env.GITHUB_ACTIONS === 'true') {
    throw new Error('REFERENCE_API is set in a GitHub workflow: it is for local trials only');
  }
  avertir(`WARNING: REFERENCE_API is set, the API comes from ${chemin}. Never deploy this build.`);
  const octets = await readFile(chemin);
  controler({ fiches, communes, phrases, resultats, pages, api: lireApi(octets, null) });
  const marque = { locale: chemin, api: empreinte(octets) };
  await remplacerDossier(dossier, { 'api.json': octets, 'marque.json': texteJson(marque) });
}

export function lireArguments(argv) {
  const options = { verifier: false, api: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--verifier') options.verifier = true;
    else if (argv[i] === '--api' && argv[i + 1] !== undefined) options.api = argv[++i];
    else throw new Error(`unknown or incomplete option ${argv[i]}`);
  }
  return options;
}

const lireJson = async (nom) => JSON.parse(await readFile(join(RACINE, 'epinglage', nom), 'utf8'));

async function principal(argv) {
  const options = lireArguments(argv);
  const journal = (ligne) => console.log(`reference: ${ligne}`);
  const pages = pagesConnues(await lireJson('pages-exemples.json'));
  if (options.api) {
    const api = lireApi(await readFile(options.api), null);
    controler({
      fiches: FICHES,
      communes: PHRASES_COMMUNES,
      phrases: PHRASES,
      resultats: MODULES,
      pages,
      api,
    });
    journal(`${FICHES.length} cards checked against ${options.api}`);
  } else if (process.env.REFERENCE_API) {
    await preparerLocale({ env: process.env, dossier: DOSSIER, pages });
  } else {
    await preparerReference({
      epinglage: await lireJson('firmware.json'),
      dossier: DOSSIER,
      pages,
      journal,
    });
  }
  if (options.verifier) {
    const avecPage = FICHES.filter((f) => f.page);
    await verifierPages(Object.fromEntries(avecPage.map((f) => [f.id, { url: f.page }])));
    journal('every page of the wiki answers');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((err) => {
    console.error(`reference: ${err.message}`);
    process.exit(1);
  });
}
