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
const DOSSIER_DOCS = 'docs/software/';
const DOSSIER_WIKI = `${DOSSIER_DOCS}micropython/`;
// The pages for the classroom: outside the folders of the languages.
const DOSSIER_CLASSE = `${DOSSIER_DOCS}pour-la-classe/`;
const DOSSIER_BLOCS = 'docs/software/blocs/';
const DOSSIER_LAB = 'site/docs/inovmicro-exao/';
const URL_DOCS = 'https://wiki.steami.cc/docs/software';
export const URL_WIKI = `${URL_DOCS}/micropython`;
const URL_LAB = 'https://wiki.labaixbidouille.com/ressources/inovmicro-exao';
const EXEMPLES_LAB = /^(?:inovmicro|kit-cyber)\//;

export const ID = ID_EXEMPLE;
const PROGRAMME = /micropython-steami-sample\/examples\/([^/\s]+\/[^/\s]+)\/main\.py$/;

// The folders of the wiki are named after the classification of the examples
// (classement.json of the archive): the program of a group is on the page
// <entry>/<group>, or on a page under it. These folders are in micropython/, except
// pour-la-classe/, which is beside it.
const DOSSIER_ENTREE = {
  apprendre: 'apprendre',
  explorer: 'explorer',
  projet: 'projets',
  parcours: 'parcours',
  classe: 'pour-la-classe',
};
// Groups whose page has another name.
const DOSSIER_RUBRIQUE = {
  premiers: 'apprendre/premiers-programmes',
  cyber: 'parcours/fiches-lab',
};

// Map id -> folder of its group in the wiki, the variants with their program.
export function rubriques({ entrees, variantes = {} }) {
  const places = new Map();
  for (const { cle, rubriques: liste } of entrees) {
    for (const r of liste) {
      const dossier = DOSSIER_RUBRIQUE[r.cle] ?? `${DOSSIER_ENTREE[cle]}/${r.cle}`;
      for (const id of r.programmes) places.set(id, dossier);
    }
  }
  for (const [id, de] of Object.entries(variantes)) {
    if (places.has(de)) places.set(id, places.get(de));
  }
  return places;
}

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

// The anchor written after a heading, {#mesure}: accents are allowed.
const ANCRE_ECRITE = /\s*\{#([^\s{}]+)\}\s*$/;

function titreDePage(texte) {
  const entete = texte.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const titre = entete?.[1].match(/^title:\s*(.+)$/m)?.[1] ?? texte.match(/^# (.+)$/m)?.[1];
  return titre
    ?.replace(ANCRE_ECRITE, '')
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
}

// Text of a heading as the site shows it: no anchor mark, no link target.
function texteTitre(brut) {
  return brut
    .replace(ANCRE_ECRITE, '')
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
      const explicite = entete[2].match(ANCRE_ECRITE)?.[1];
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
    .slice(DOSSIER_DOCS.length)
    .replace(/\.md$/, '')
    .replace(/\/index$/, '');
  return `${URL_DOCS}/${sans}`;
}

// The path of a page as the classification names it.
const cheminDansRubriques = (chemin) =>
  chemin.slice((chemin.startsWith(DOSSIER_WIKI) ? DOSSIER_WIKI : DOSSIER_DOCS).length);

// The page of an example that no MicroPython page shows: the twin of the page of
// blocks that shows it, or the page of its group, or the home page.
function pageDeRepli(id, place, pagesWiki, pagesBlocs) {
  const jumelles = [...pagesBlocs]
    .filter(([, texte]) => texte.includes(` sample="${id}"`))
    .map(([chemin]) => chemin.slice(DOSSIER_BLOCS.length));
  const candidats = [
    ...jumelles.filter((c) => place && dansDossier(c, place)),
    ...jumelles,
    ...(place ? [`${place}/index.md`, `${place}.md`] : []),
    'index.md',
  ].flatMap((c) => [DOSSIER_WIKI + c, DOSSIER_DOCS + c]);
  const chemin = candidats.find((c) => pagesWiki.has(c));
  return { url: adressePage(chemin), page: titreDePage(pagesWiki.get(chemin)), site: SITE_WIKI };
}

// True for the page of the folder, `explorer/distance.md`, and those under it.
const dansDossier = (chemin, dossier) =>
  chemin === `${dossier}.md` || chemin.startsWith(`${dossier}/`);

// wiki and lab: [{ chemin, texte }], paths from the root of each repository.
// declarent: Set of the ids that declare libraries, which the editor installs: a
// norun in the wiki is no reason not to try them here.
// places: Map id -> folder of its group in the wiki (see rubriques).
// Returns { [id]: { url, page, site, confirmation?, essai? } }.
export function pagesExemples({ ids, wiki, lab, declarent = new Set(), rubriqueDe = new Map() }) {
  for (const id of ids) {
    if (!ID.test(id)) throw new Error(`invalid example id ${JSON.stringify(id)}`);
  }
  const connus = new Set(ids);
  const pagesWiki = new Map(
    wiki
      .filter((f) => f.chemin.startsWith(DOSSIER_WIKI) || f.chemin.startsWith(DOSSIER_CLASSE))
      .map((f) => [f.chemin, f.texte]),
  );
  const pagesLab = lab
    .filter((f) => f.chemin.startsWith(DOSSIER_LAB) && !/(^|\/)_/.test(f.chemin))
    .sort((a, b) => {
      const dernier = (f) => /\/c0[12]-/.test(f.chemin);
      return dernier(a) - dernier(b) || (a.chemin < b.chemin ? -1 : 1);
    });
  const pagesBlocs = new Map(
    wiki
      .filter((f) => f.chemin.startsWith(DOSSIER_BLOCS))
      .sort((a, b) => (a.chemin < b.chemin ? -1 : 1))
      .map((f) => [f.chemin, f.texte]),
  );

  // Every place of an example, in order of preference.
  const places = new Map(ids.map((id) => [id, []]));
  for (const chemin of [...pagesWiki.keys()].sort()) {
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
    const rubrique = rubriqueDe.get(id);
    // The page of its group first, then one that shows the code, then the others.
    const rang = (p) => {
      const lien = p.norun === undefined ? 1 : 0;
      if (p.site !== SITE_WIKI) return 4 + lien;
      const chemin = cheminDansRubriques(p.chemin);
      return (rubrique && dansDossier(chemin, rubrique) ? 0 : 2) + lien;
    };
    const lieux = places.get(id).sort((a, b) => rang(a) - rang(b));
    const lieu = lieux[0];
    let entree;
    if (!lieu) {
      entree = pageDeRepli(id, rubrique, pagesWiki, pagesBlocs);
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

// The classification at the root of the archive.
export function classementDeLArchive(octets) {
  const { 'classement.json': contenu } = unzipSync(octets, {
    filter: (f) => f.name === 'classement.json',
  });
  if (!contenu) throw new Error('classement.json missing in the archive');
  return JSON.parse(strFromU8(contenu));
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
    wiki: [
      ...(await lireMarkdown(options.wiki, DOSSIER_WIKI)),
      ...(await lireMarkdown(options.wiki, DOSSIER_CLASSE)),
      ...(await lireMarkdown(options.wiki, DOSSIER_BLOCS)),
    ],
    lab: await lireMarkdown(options.lab, DOSSIER_LAB),
    declarent: avecBibliotheques(archive),
    rubriqueDe: rubriques(classementDeLArchive(archive)),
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
