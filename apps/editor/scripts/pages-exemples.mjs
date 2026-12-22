// Says, for each program of the examples archive, which page of a wiki goes
// further, whether the program asks for a confirmation before running and
// whether it can be tried from that page. Writes epinglage/pages-exemples.json,
// read at build time. The pages come from the sources of two wikis:
// - wiki STeaMi (steamicc/wiki_steami), docs/software/micropython/**: a code
//   block `file=…/micropython-steami-sample/examples/<id>/main.py` or a
//   <LienSample id="<id>"> places an example under the heading above it;
// - Wiki@LAB, site/docs/inovmicro-exao/*: pages of the inovmicro and kit-cyber
//   examples, linked as a whole.
// Usage: node pages-exemples.mjs --archive <zip> --wiki <root of wiki_steami>
//   --lab <root of Wiki@LAB> [--verifier] [--sortie <file>]
// --verifier asks each public page and fails when one does not answer 200 or
// lacks the anchor.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import GithubSlugger from 'github-slugger';
import { ID_EXEMPLE } from '../src/exemples/catalogue.mjs';
import { dependancesDeclarees } from './bibliotheques.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SORTIE = join(RACINE, 'epinglage', 'pages-exemples.json');

export const SITE_WIKI = 'wiki STeaMi';
const SITE_LAB = 'Wiki@LAB';
const DOSSIER_WIKI = 'docs/software/micropython/';
const DOSSIER_LAB = 'site/docs/inovmicro-exao/';
export const URL_WIKI = 'https://wiki.steami.cc/docs/software/micropython';
const URL_LAB = 'https://wiki.labaixbidouille.com/ressources/inovmicro-exao';
const EXEMPLES_LAB = /^(?:inovmicro|kit-cyber)\//;

export const ID = ID_EXEMPLE;
const PROGRAMME = /micropython-steami-sample\/examples\/([^/\s]+\/[^/\s]+)\/main\.py$/;

// Pages for the examples that no page places, by id then by folder.
const PAGE_PAR_ID = {
  'io/led': 'io/leds',
  'io/clignoter-led': 'io/leds',
  'io/jouer-son': 'io/buzzer',
  'io/roi-de-la-montagne': 'io/buzzer',
  'io/lire-boutons': 'io/boutons',
  'ecran/titre-valeur-barre': 'ecran/widgets/titre-valeur-barre',
  'activites/calibration-verifier-cap': 'activites/calibration',
  'stockage/usb': 'stockage/disque-usb',
  'io/entree-analogique': 'io/broches',
  'io/entree-numerique': 'io/broches',
  'io/sortie-numerique': 'io/broches',
  'io/pwm': 'io/broches',
  'io/pads': 'io/pads',
};
const PAGE_PAR_DOSSIER = {
  distance: 'capteurs/distance',
  boussole: 'capteurs/boussole',
  environnement: 'capteurs/environnement',
  lumiere: 'capteurs/lumiere',
  microphone: 'capteurs/microphone',
  mouvement: 'capteurs/mouvement',
  carte: 'carte',
  communication: 'communication',
  ecran: 'ecran',
  stockage: 'stockage',
  activites: 'activites',
  io: 'io',
};

// Tokens of the meta of a code block: key=value (quotes allowed) or a bare
// word. Same grammar as plugins/remark-micropython-run.js of the wiki.
const JETON = /([A-Za-z_][\w-]*)=(?:"([^"]*)"|'([^']*)'|(\S+))|\S+/g;

function lireMeta(meta) {
  const resultat = { norun: false, file: undefined, confirm: undefined };
  for (const m of meta.matchAll(JETON)) {
    const valeur = m[2] ?? m[3] ?? m[4];
    if (m[0] === 'norun') resultat.norun = true;
    else if (m[1] === 'file') resultat.file = valeur;
    else if (m[1] === 'confirm') resultat.confirm = valeur;
  }
  return resultat;
}

function titreDePage(texte) {
  const entete = texte.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const titre = entete?.[1].match(/^title:\s*(.+)$/m)?.[1] ?? texte.match(/^# (.+)$/m)?.[1];
  return titre
    ?.replace(/\s*\{#[\w-]+\}\s*$/, '')
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
}

// Text of a heading as the site shows it: no anchor mark, no link target.
function texteTitre(brut) {
  return brut
    .replace(/\s*\{#[\w-]+\}\s*$/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim();
}

// What a page places: [{ id, titre, ancre, norun, confirm }] in document
// order. titre and ancre are those of the heading above (absent before the
// first one and under the title of the page); norun and confirm only for a code block.
function lirePage(texte, ids) {
  const slugger = new GithubSlugger();
  const places = [];
  let titre;
  let ancre;
  let cloture = null;
  for (const ligne of texte.split(/\r?\n/)) {
    const fence = ligne.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (cloture) {
      if (
        fence &&
        fence[1][0] === cloture[0] &&
        fence[1].length >= cloture.length &&
        !fence[2].trim()
      ) {
        cloture = null;
      }
      continue;
    }
    if (fence) {
      cloture = fence[1];
      const { file, norun, confirm } = lireMeta(fence[2].trim().split(/\s+/).slice(1).join(' '));
      const id = file?.match(PROGRAMME)?.[1];
      if (id && ids.has(id)) places.push({ id, titre, ancre, norun, confirm });
      continue;
    }
    const entete = ligne.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (entete) {
      const explicite = entete[2].match(/\{#([\w-]+)\}\s*$/)?.[1];
      if (entete[1].length === 1) {
        // The title of the page: the site gives it no anchor.
        titre = undefined;
        ancre = undefined;
      } else {
        titre = texteTitre(entete[2]);
        // As the site does, a heading with an explicit anchor does not take a slug.
        ancre = explicite ?? slugger.slug(titre);
      }
      continue;
    }
    for (const m of ligne.matchAll(/<LienSample\s+id="([^"]+)"/g)) {
      if (ids.has(m[1])) places.push({ id: m[1], titre, ancre });
    }
  }
  return places;
}

// A heading that is a name in the code (color_lamp, digitalCompass, `x`).
const NOM_DE_CODE = /[`_]|\.py|^[a-z]|^\S*[a-z][A-Z]/;
// A heading that many pages have: the title of the page says more.
const TITRE_COMMUN = /^Le programme$/;

function adressePage(chemin) {
  const sans = chemin
    .slice(DOSSIER_WIKI.length)
    .replace(/\.md$/, '')
    .replace(/(^|\/)index$/, '');
  return sans ? `${URL_WIKI}/${sans}` : URL_WIKI;
}

// The page of the table for an example nothing places, or the home page.
function pageParTable(id, pagesWiki) {
  const cible = PAGE_PAR_ID[id] ?? PAGE_PAR_DOSSIER[id.split('/')[0]] ?? '';
  const chemin = [`${cible}.md`, `${cible}/index.md`]
    .map((f) => DOSSIER_WIKI + f.replace(/^\/|^\.md$/, ''))
    .find((f) => pagesWiki.has(f));
  if (!chemin) throw new Error(`${id}: no page ${cible || 'index'} in the wiki`);
  return { url: adressePage(chemin), page: titreDePage(pagesWiki.get(chemin)), site: SITE_WIKI };
}

const estActivites = (chemin) => chemin.startsWith(`${DOSSIER_WIKI}activites/`);

// wiki and lab: [{ chemin, texte }], paths from the root of each repository.
// declarent: Set of the ids that declare libraries, which the editor installs: a
// norun in the wiki is no reason not to try them here.
// Returns { [id]: { url, page, site, confirmation?, essai? } }.
export function pagesExemples({ ids, wiki, lab, declarent = new Set() }) {
  for (const id of ids) {
    if (!ID.test(id)) throw new Error(`invalid example id ${JSON.stringify(id)}`);
  }
  const connus = new Set(ids);
  const pagesWiki = new Map(
    wiki.filter((f) => f.chemin.startsWith(DOSSIER_WIKI)).map((f) => [f.chemin, f.texte]),
  );
  const pagesLab = lab
    .filter((f) => f.chemin.startsWith(DOSSIER_LAB) && !/(^|\/)_/.test(f.chemin))
    .sort((a, b) => {
      const dernier = (f) => /\/c0[12]-/.test(f.chemin);
      return dernier(a) - dernier(b) || (a.chemin < b.chemin ? -1 : 1);
    });
  const chemins = [...pagesWiki.keys()].sort();
  const ordreWiki = [...chemins.filter(estActivites), ...chemins.filter((c) => !estActivites(c))];

  // Every place of an example, in order of preference.
  const places = new Map(ids.map((id) => [id, []]));
  for (const chemin of ordreWiki) {
    const texte = pagesWiki.get(chemin);
    for (const p of lirePage(texte, connus)) {
      places.get(p.id).push({ ...p, chemin, site: SITE_WIKI, pageTitre: titreDePage(texte) });
    }
  }
  for (const { chemin, texte } of pagesLab) {
    for (const p of lirePage(texte, connus)) {
      if (EXEMPLES_LAB.test(p.id)) {
        places.get(p.id).push({ ...p, chemin, site: SITE_LAB, pageTitre: titreDePage(texte) });
      }
    }
  }

  const resultat = {};
  for (const id of ids) {
    const lieux = places.get(id);
    const lieu = lieux[0];
    let entree;
    if (!lieu) {
      entree = pageParTable(id, pagesWiki);
    } else if (lieu.site === SITE_LAB) {
      const nom = lieu.chemin.slice(DOSSIER_LAB.length).replace(/\.md$/, '');
      entree = { url: `${URL_LAB}/${nom}`, page: lieu.pageTitre, site: SITE_LAB };
    } else {
      const nomme = lieu.titre && !NOM_DE_CODE.test(lieu.titre) && !TITRE_COMMUN.test(lieu.titre);
      entree = {
        url: adressePage(lieu.chemin) + (lieu.ancre ? `#${lieu.ancre}` : ''),
        page: nomme ? lieu.titre : lieu.pageTitre,
        site: SITE_WIKI,
      };
    }
    const confirmation = lieux.find((p) => p.confirm)?.confirm;
    if (confirmation) entree.confirmation = confirmation;
    const blocs = lieux.filter((p) => p.norun !== undefined);
    if (blocs.length > 0 && blocs.every((p) => p.norun) && !declarent.has(id)) {
      entree.essai = 'taille';
    }
    resultat[id] = entree;
  }
  return resultat;
}

const SIMULTANES = 6;
const DELAI_MS = 20000;

// Asks each page once (one retry on failure) and checks the anchors. Throws
// with every problem found.
export async function verifierPages(entrees, { recuperer = fetch, simultanes = SIMULTANES } = {}) {
  const ancres = new Map();
  for (const [id, { url }] of Object.entries(entrees)) {
    const [page, ancre] = url.split('#');
    if (!ancres.has(page)) ancres.set(page, []);
    if (ancre) ancres.get(page).push({ id, ancre });
  }

  async function lire(url) {
    const reponse = await recuperer(url, { signal: AbortSignal.timeout(DELAI_MS) });
    if (reponse.status !== 200) throw new Error(`HTTP ${reponse.status}`);
    return reponse.text();
  }

  const problemes = [];
  const pages = [...ancres.keys()];
  async function traiter(url) {
    let html;
    try {
      try {
        html = await lire(url);
      } catch {
        html = await lire(url);
      }
    } catch (err) {
      problemes.push(`${url}: ${err.message}`);
      return;
    }
    const presents = new Set([...html.matchAll(/\bid="?([^"\s>]+)/g)].map((m) => m[1]));
    for (const { id, ancre } of ancres.get(url)) {
      if (!presents.has(ancre)) problemes.push(`${id}: anchor "${ancre}" missing in ${url}`);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(simultanes, pages.length) }, async () => {
      while (pages.length > 0) await traiter(pages.shift());
    }),
  );
  if (problemes.length > 0) throw new Error(problemes.sort().join('\n'));
}

// Ids of the programs of the archive: examples/<id>/main.py only. Another
// file is left out (main-vittascience.py, annexes); a main.py with a wrong
// path is an error.
export function idsDeLArchive(octets) {
  // Only the names are read: nothing is decompressed.
  const noms = [];
  unzipSync(octets, {
    filter: (f) => {
      if (f.name.endsWith('/main.py')) noms.push(f.name);
      return false;
    },
  });
  return noms
    .map((nom) => {
      const id = nom.match(/^examples\/(.+)\/main\.py$/)?.[1];
      if (!id || !ID.test(id)) throw new Error(`unexpected path in the archive: ${nom}`);
      return id;
    })
    .sort();
}

// Set of the ids of the archive with a package.json, checked: they declare the
// libraries that they need.
export function avecBibliotheques(octets) {
  const paquets = unzipSync(octets, { filter: (f) => f.name.endsWith('/package.json') });
  return new Set(
    Object.entries(paquets).map(([nom, contenu]) => {
      const id = nom.match(/^examples\/(.+)\/package\.json$/)?.[1];
      if (!id || !ID.test(id)) throw new Error(`unexpected path in the archive: ${nom}`);
      dependancesDeclarees(strFromU8(contenu), id);
      return id;
    }),
  );
}

async function lireMarkdown(racine, dossier) {
  let noms;
  try {
    noms = await readdir(join(racine, dossier), { recursive: true });
  } catch (err) {
    throw new Error(`${join(racine, dossier)}: ${err.message}`);
  }
  const fichiers = noms.filter((n) => n.endsWith('.md')).sort();
  return Promise.all(
    fichiers.map(async (n) => ({
      chemin: `${dossier}${n.split('\\').join('/')}`,
      texte: await readFile(join(racine, dossier, n), 'utf8'),
    })),
  );
}

export function lireArguments(argv) {
  const options = { verifier: false, sortie: SORTIE };
  const valeurs = {
    '--archive': 'archive',
    '--wiki': 'wiki',
    '--lab': 'lab',
    '--sortie': 'sortie',
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--verifier') options.verifier = true;
    else if (valeurs[argv[i]] && argv[i + 1] !== undefined) options[valeurs[argv[i]]] = argv[++i];
    else throw new Error(`unknown or incomplete option ${argv[i]}`);
  }
  for (const requis of ['archive', 'wiki', 'lab']) {
    if (!options[requis]) throw new Error(`missing --${requis}`);
  }
  return options;
}

async function principal(argv) {
  const options = lireArguments(argv);
  const archive = await readFile(options.archive);
  const ids = idsDeLArchive(archive);
  const entrees = pagesExemples({
    ids,
    wiki: await lireMarkdown(options.wiki, DOSSIER_WIKI),
    lab: await lireMarkdown(options.lab, DOSSIER_LAB),
    declarent: avecBibliotheques(archive),
  });
  if (options.verifier) await verifierPages(entrees);
  await writeFile(options.sortie, `${JSON.stringify(entrees, null, 2)}\n`);
  console.log(`${ids.length} examples -> ${options.sortie}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
