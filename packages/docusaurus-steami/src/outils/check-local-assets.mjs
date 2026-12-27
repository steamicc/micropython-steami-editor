#!/usr/bin/env node
// Valide les références d'images et de médias locaux vers static/.
//
// Le build Docusaurus ne vérifie QUE les images markdown `![](...)` et les
// liens de pages. Les `<img src="/img/...">`, `<video src>`, `poster=`,
// `<source src>` et `<audio src>` (HTML ou JSX) vers des fichiers statiques
// ne sont PAS validés : un fichier renommé ou supprimé donne une 404 silencieuse
// en production. Ce script scanne docs/ et src/.
//
// Un fichier présent en local mais ignoré par .gitignore fait aussi échouer le
// contrôle : sans cela, il passe sur le poste de l'auteur et manque en
// production (cas des vidéos .webm de LabAixBidouille/wikilab#376).
//
// Il vérifie aussi que chaque image du dépôt porte l'extension de son contenu.
// Un PNG nommé `.svg` ne s'affiche pas ; un PNG nommé `.jpg` ou `.webp`
// s'affiche, mais trompe quiconque le reprend.
//
// Usage, depuis la racine du site (le dossier qui contient static/, src/ et docs/) :
// node node_modules/@steamicc/docusaurus-steami/src/outils/check-local-assets.mjs
// Exit 1 si au moins une référence non-exceptée pointe vers un fichier absent
// ou ignoré par git, ou si une image ne porte pas l'extension de son contenu.

import {
  readFileSync,
  existsSync,
  readdirSync,
  statSync,
  lstatSync,
  openSync,
  readSync,
  closeSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Le site est le dossier courant ; le dépôt peut le contenir dans un sous-dossier (site/).
const SITE = process.cwd();
const REPO_ROOT = racineDuDepot(SITE);
const STATIC_ROOT = join(SITE, 'static');
const SCAN_DIRS = [join(SITE, 'src'), join(SITE, 'docs')];
// Le dossier static/ tel qu'on le nomme depuis la racine du dépôt (« static » ou « site/static »).
const STATIC_NOMME = relative(REPO_ROOT, STATIC_ROOT) || 'static';

function racineDuDepot(dossier) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dossier,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return dossier;
  }
}

// Un dépôt qui traite les .svg comme du texte (.gitattributes) abîme un PNG nommé .svg.
function svgTraitesEnTexte() {
  try {
    return /^\*\.svg\s+text\b/m.test(readFileSync(join(REPO_ROOT, '.gitattributes'), 'utf8'));
  } catch {
    return false;
  }
}

// Références cassées connues et tracées ailleurs, tolérées pour ne pas
// bloquer la CI. Retirer une entrée dès que l'issue liée est résolue.
const KNOWN_MISSING = new Set([]);

const IMG_EXT = String.raw`\.(?:png|jpe?g|svg|webp|gif|avif)`;
const MEDIA_EXT = /\.(?:webm|mp4|m4v|ogv|mov|mp3|m4a|ogg|oga|wav|vtt)$/i;
const IMG_EXT_FIN = new RegExp(`${IMG_EXT}$`, 'i');
// Capture le contenu COMPLET entre délimiteurs (tolère parenthèses, espaces,
// accents — le piège récurrent est un regex `[^)]` qui rate `… (2).png`).
const PATTERNS = [
  // Attributs `src=` et `poster=` (img, video, source, audio), en HTML
  // (`src="…"`, `src='…'`) comme en JSX (`src={'…'}`, `src={"…"}`).
  /\b(?:src|poster)\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*(?:"([^"]+)"|'([^']+)')\s*\})/gi,
  // markdown ![](…) : l'URL peut contenir des parenthèses équilibrées
  // (ex. `…image_(2).png`) — un simple `[^)]` les raterait.
  new RegExp(`!\\[[^\\]]*\\]\\((/img/(?:[^()\\s]|\\([^()]*\\))*?${IMG_EXT})\\)`, 'gi'),
  new RegExp(`(?:image|thumbnail|icon):\\s*'(/img/[^']+?${IMG_EXT})'`, 'gi'), // data files
];

// Une référence d'attribut est retenue si elle vise une image sous /img/ ou
// un média n'importe où sous static/. Les adresses externes (https:,
// //cdn…) et relatives ne concernent pas ce contrôle.
function estReferenceLocale(ref) {
  if (!ref.startsWith('/') || ref.startsWith('//')) return false;
  const chemin = ref.split(/[?#]/)[0];
  if (MEDIA_EXT.test(chemin)) return true;
  return chemin.startsWith('/img/') && IMG_EXT_FIN.test(chemin);
}

// Références locales d'images et de médias d'un fichier source, dans l'ordre.
export function referencesLocales(texte) {
  const trouvees = [];
  for (const re of PATTERNS) {
    for (const m of texte.matchAll(re)) {
      const ref = m.slice(1).find((g) => g !== undefined);
      if (estReferenceLocale(ref)) trouvees.push({ index: m.index, ref });
    }
  }
  return trouvees.sort((a, b) => a.index - b.index).map((t) => t.ref);
}

// Parmi `chemins` (absolus), ceux que git ignore. Un fichier suivi reste
// accepté même s'il correspond à un motif (ajout forcé). Sans git, aucun.
export function fichiersIgnores(chemins, racine = REPO_ROOT) {
  if (chemins.length === 0) return new Set();
  try {
    const out = execFileSync('git', ['check-ignore', '--stdin', '-z'], {
      cwd: racine,
      input: chemins.join('\0') + '\0',
      encoding: 'utf8',
    });
    return new Set(out.split('\0').filter(Boolean));
  } catch (err) {
    // Code 1 : aucun chemin ignoré. Autre erreur : git indisponible.
    if (err.status === 1) return new Set();
    console.log('git indisponible : fichiers ignorés non vérifiés.');
    return new Set();
  }
}

function walk(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) walk(f, acc);
    else if (/\.(mdx?|tsx?|jsx?)$/.test(e.name)) acc.push(f);
  }
  return acc;
}

function verifierReferences() {
  let checked = 0;
  const broken = [];
  const presents = [];
  const knownHit = new Set();

  for (const root of SCAN_DIRS) {
    for (const file of walk(root)) {
      const txt = readFileSync(file, 'utf8');
      for (const ref of referencesLocales(txt)) {
        checked++;
        let decoded;
        try {
          decoded = decodeURIComponent(ref.split(/[?#]/)[0]);
        } catch {
          decoded = ref;
        }
        // Placeholders du template (<id-fiche>, <svg>…) : on ignore.
        if (decoded.includes('<')) continue;
        const source = file.replace(REPO_ROOT + '/', '');
        const fsPath = join(STATIC_ROOT, decoded.replace(/^\//, ''));
        if (existsSync(fsPath) && statSync(fsPath).isFile()) {
          presents.push({ file: source, ref, fsPath });
          continue;
        }
        if (KNOWN_MISSING.has(decoded)) {
          knownHit.add(decoded);
          continue;
        }
        broken.push({ file: source, ref });
      }
    }
  }

  const ignores = fichiersIgnores([...new Set(presents.map((p) => p.fsPath))]);
  const ignored = presents.filter((p) => ignores.has(p.fsPath));

  console.log(`Références d'images et de médias vérifiées : ${checked}`);
  if (knownHit.size) {
    console.log(`Exceptions connues tolérées : ${knownHit.size} (cf. KNOWN_MISSING)`);
  }

  let failed = false;
  if (broken.length === 0) {
    console.log('✓ Aucune référence cassée.');
  } else {
    failed = true;
    console.error(`\n✖ ${broken.length} référence(s) cassée(s) :`);
    for (const b of broken) console.error(`  ${b.file}  →  ${b.ref}`);
    console.error(
      `\nVérifiez le nom/chemin du fichier sous ${STATIC_NOMME}, ou ajoutez une ` +
        'exception tracée dans KNOWN_MISSING si une issue couvre déjà le cas.',
    );
  }
  if (ignored.length === 0) {
    console.log('✓ Aucun fichier référencé ignoré par git.');
  } else {
    failed = true;
    console.error(`\n✖ ${ignored.length} référence(s) vers un fichier ignoré par git :`);
    for (const i of ignored) console.error(`  ${i.file}  →  ${i.ref}`);
    console.error(
      "\nLe fichier existe sur ce poste mais n'entrera pas dans le dépôt : il manquera " +
        'en production. Ajoutez une exception dans .gitignore (`!chemin`) ou `git add -f`.',
    );
  }
  return failed;
}

// --- Le contenu de chaque image correspond à son extension ---
//
// On vérifie chaque image suivie ou à suivre (`git ls-files`), pas seulement
// static/. Sans git (archive), on se rabat sur static/.

const startsWith = (buf, bytes, offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);
const ascii = (s) => [...Buffer.from(s, 'latin1')];

// Lit les `n` premiers octets d'un fichier, sans charger le reste.
function head(path, n) {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(n);
    const read = readSync(fd, buf, 0, n, 0);
    return buf.subarray(0, read);
  } finally {
    closeSync(fd);
  }
}

// Marques d'une boîte ftyp ISO-BMFF : la majeure (octet 8) puis les
// compatibles (de l'octet 16 à la fin de la boîte). Un AVIF doit déclarer
// `avif` ou `avis` parmi elles, pas forcément en marque majeure.
function ftypBrands(buf) {
  if (!startsWith(buf, ascii('ftyp'), 4)) return [];
  const end = Math.min(buf.readUInt32BE(0), buf.length);
  const brands = [buf.toString('latin1', 8, 12)];
  for (let i = 16; i + 4 <= end; i += 4) brands.push(buf.toString('latin1', i, i + 4));
  return brands;
}

// Texte d'un SVG : UTF-16 quand un BOM l'annonce, UTF-8 sinon. Un octet nul
// hors UTF-16 signale un binaire : ce n'est pas un SVG.
function svgText(buf) {
  const utf16 = (b) => b.subarray(0, b.length - (b.length % 2));
  if (startsWith(buf, [0xff, 0xfe])) return utf16(buf.subarray(2)).toString('utf16le');
  if (startsWith(buf, [0xfe, 0xff]))
    return Buffer.from(utf16(buf.subarray(2)))
      .swap16()
      .toString('utf16le');
  if (buf.includes(0)) return null;
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

// Un SVG a `svg` pour élément racine. Seuls le précèdent la déclaration XML,
// des instructions de traitement, des commentaires et un DOCTYPE (sous-ensemble
// interne compris).
const SVG_ROOT =
  /^\s*(?:(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\])?\s*>)\s*)*<(?:[\w.-]+:)?svg[\s/>]/i;

// Reconnaît le format d'un fichier. Renvoie null si inconnu.
function sniff(path, ext) {
  if (ext === 'svg') {
    const text = svgText(readFileSync(path));
    if (text !== null && SVG_ROOT.test(text)) return 'svg';
  }
  // 512 octets couvrent les signatures et une boîte ftyp ordinaire.
  const buf = head(path, 512);
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(buf, ascii('GIF8'))) return 'gif';
  if (startsWith(buf, ascii('RIFF')) && startsWith(buf, ascii('WEBP'), 8)) return 'webp';
  if (ftypBrands(buf).some((b) => b === 'avif' || b === 'avis')) return 'avif';
  if (startsWith(buf, [0x00, 0x00, 0x01, 0x00])) return 'ico';
  if (startsWith(buf, ascii('%PDF-'))) return 'pdf';
  return null;
}

const EXPECTED = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  gif: 'gif',
  webp: 'webp',
  avif: 'avif',
  ico: 'ico',
  pdf: 'pdf',
  svg: 'svg',
};

const extOf = (name) => name.split('.').pop().toLowerCase();

function walkStatic(dir, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) walkStatic(f, acc);
    else acc.push(f);
  }
  return acc;
}

// Fichiers suivis et nouveaux fichiers non ignorés (node_modules, build exclus).
function listFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    return [...new Set(out.split('\0').filter(Boolean))].map((f) => join(REPO_ROOT, f));
  } catch {
    console.log(`git indisponible : signatures vérifiées sous ${STATIC_NOMME} seulement.`);
    return walkStatic(STATIC_ROOT);
  }
}

function verifierSignatures() {
  let failed = false;
  const mismatched = [];
  const images = listFiles().filter((f) => extOf(f) in EXPECTED);
  let verified = 0;
  for (const path of images) {
    const ext = extOf(path);
    // Un fichier suivi mais supprimé de la copie de travail n'a rien à vérifier.
    try {
      lstatSync(path);
    } catch {
      continue;
    }
    let found;
    try {
      found = sniff(path, ext) ?? 'format inconnu';
    } catch (err) {
      found = `illisible (${err.code ?? err.message})`;
    }
    verified++;
    if (found !== EXPECTED[ext]) {
      mismatched.push({ file: path.replace(REPO_ROOT + '/', ''), ext, found });
    }
  }

  console.log(`Images dont la signature est vérifiée : ${verified}`);
  if (mismatched.length === 0) {
    console.log("✓ Chaque image porte l'extension de son contenu.");
  } else {
    failed = true;
    console.error(
      `\n✖ ${mismatched.length} image(s) dont le contenu ne correspond pas à l'extension :`,
    );
    for (const m of mismatched)
      console.error(`  ${m.file}  →  contenu ${m.found}, extension .${m.ext}`);
    console.error(
      '\nRenommez le fichier selon son contenu et mettez à jour ses références.' +
        (svgTraitesEnTexte()
          ? ' Un faux .svg est corrompu par la conversion de fin de ligne que .gitattributes impose au texte.'
          : ''),
    );
  }

  return failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const refsKo = verifierReferences();
  const sigKo = verifierSignatures();
  process.exit(refsKo || sigKo ? 1 : 0);
}
