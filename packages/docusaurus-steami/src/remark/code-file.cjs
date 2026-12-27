/**
 * Remark plugin to import code from external files.
 *
 * Usage in Markdown:
 *
 *   ```python file=.external/micropython-steami-lib/lib/ism330dl/examples/basic_read.py
 *   ```
 *
 * The empty code block with a `file=path` meta attribute is replaced
 * at build time with the content of the referenced file.
 *
 * Security: only relative paths under allowed directories are accepted.
 */
const fs = require('fs');
const path = require('path');
const process = require('node:process');

/** Minimal AST visitor to avoid external dependency on unist-util-visit. */
function visit(tree, type, fn) {
  if (tree.type === type) fn(tree);
  if (tree.children) {
    for (const child of tree.children) {
      visit(child, type, fn);
    }
  }
}

/** Allowed base directories for file imports. */
const ALLOWED_DIRS = ['.external/'];

/**
 * Check that `filePath` is relative, without `..`, under an allowed directory,
 * and return its absolute path. Shared with remark-micropython-run (files=).
 */
function resolveAllowedPath(filePath, rootDir, label) {
  // Security: reject absolute paths
  if (path.isAbsolute(filePath)) {
    throw new Error(`[${label}] Absolute paths are not allowed: ${filePath}`);
  }

  // Security: reject path traversal
  const normalized = path.normalize(filePath);
  if (normalized.startsWith('..')) {
    throw new Error(`[${label}] Path traversal is not allowed: ${filePath}`);
  }

  // Security: restrict to allowed directories
  const allowed = ALLOWED_DIRS.some((dir) => normalized.startsWith(dir));
  if (!allowed) {
    throw new Error(
      `[${label}] File must be in one of: ${ALLOWED_DIRS.join(', ')}. Got: ${filePath}`,
    );
  }

  return path.resolve(rootDir, normalized);
}

/**
 * Les croquis d'arduino-steami-sample commencent par un en-tête « // Croquis
 * de la page du wiki … » suivi d'une ligne vide : il sert à retrouver la page
 * depuis le dépôt, mais n'a rien à faire dans le bloc affiché par la page
 * qu'il désigne.
 */
function stripSampleHeader(content, normalizedPath) {
  if (!normalizedPath.split(path.sep).join('/').startsWith('.external/arduino-steami-sample/')) {
    return content;
  }
  return content.replace(/^\/\/ Croquis de la page du wiki[^\n]*\n(?:\/\/[^\n]*\n)*\n*/, '');
}

/**
 * Programme principal d'un exemple de micropython-steami-sample :
 * `.external/micropython-steami-sample/examples/<page>/<exemple>/main.py`.
 * (L'archive v1.0.2 n'a pas de sous-dossier par carte : seul ce niveau existe.)
 */
const PROGRAMME_SAMPLE =
  /^\.external\/micropython-steami-sample\/examples\/[^/]+\/[^/]+\/main\.py$/;

// Programme d'un exemple du sample ou sa variante pour les blocs de Vittascience
// (main-vittascience.py) : le paquet commun dit lesquels, et retire leur docstring de tête, à
// l'affichage comme pour les blocs.
const { PROGRAMME_OU_VARIANTE_SAMPLE, stripSampleDocstring } = require('../sample/docstring.cjs');

/**
 * Ligne de version imposée par CONVENTIONS.md et lue par l'audit hebdomadaire
 * (.github/workflows/firmware-audit.yml) : `# Testée avec firmware STeaMi X.Y.Z`.
 */
const LIGNE_VERSION = /^# Testée avec firmware STeaMi \d+\.\d+\.\d+/m;

/** Versions épinglées déjà lues, par chemin : le fichier n'est lu qu'une fois par build. */
const versionsLues = new Map();

/**
 * Version du logiciel STeaMi épinglée dans `micropython.json` (racine du site),
 * sans le `v` initial : « v0.70.0 » donne « 0.70.0 ».
 */
function versionEpinglee(rootDir) {
  const chemin = path.resolve(rootDir, 'micropython.json');
  if (!versionsLues.has(chemin)) {
    let version;
    try {
      version = String(JSON.parse(fs.readFileSync(chemin, 'utf-8')).version).replace(/^v/, '');
    } catch {
      throw new Error(`[remark-code-file] Version épinglée illisible : ${chemin}`);
    }
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      throw new Error(`[remark-code-file] Version épinglée invalide (X.Y.Z attendu) : ${version}`);
    }
    versionsLues.set(chemin, version);
  }
  return versionsLues.get(chemin);
}

/**
 * Ajoute en tête d'un programme MicroPython du sample la ligne
 * `# Testée avec firmware STeaMi X.Y.Z` (version épinglée du wiki), sauf s'il
 * en porte déjà une. Les autres fichiers sont rendus tels quels.
 */
function addVersionLine(content, normalizedPath, rootDir) {
  if (!PROGRAMME_OU_VARIANTE_SAMPLE.test(normalizedPath.split(path.sep).join('/'))) return content;
  if (LIGNE_VERSION.test(content)) return content;
  return `# Testée avec firmware STeaMi ${versionEpinglee(rootDir)}\n${content}`;
}

/**
 * Options, propres à chaque site :
 * - `ligneVersion` : ajouter la ligne « Testée avec firmware STeaMi X.Y.Z » en tête des programmes
 *   MicroPython du sample (version lue dans `micropython.json`, à la racine du site) ;
 * - `conseil` : phrase ajoutée au message d'un fichier introuvable (une commande du site, par
 *   exemple).
 */
function remarkCodeFile({ ligneVersion = false, conseil = '' } = {}) {
  return (tree, file) => {
    visit(tree, 'code', (node) => {
      if (!node.meta) return;

      const match = node.meta.match(/(?:^|\s)file=(\S+)/);
      if (!match) return;

      const filePath = match[1];

      const rootDir = file.cwd || process.cwd();
      const absolutePath = resolveAllowedPath(filePath, rootDir, 'remark-code-file');
      const normalized = path.normalize(filePath);

      let brut;
      try {
        brut = fs.readFileSync(absolutePath, 'utf-8');
      } catch {
        const relPath = path.relative(rootDir, absolutePath);
        throw new Error(
          `[remark-code-file] File not found: ${relPath}. Run "npm run prebuild" to fetch external examples. ` +
            'If they are already fetched, the example was probably removed or renamed upstream.' +
            (conseil ? ` ${conseil}` : ''),
        );
      }

      const sansEntete = stripSampleDocstring(stripSampleHeader(brut, normalized), normalized);
      node.value = (
        ligneVersion ? addVersionLine(sansEntete, normalized, rootDir) : sansEntete
      ).trimEnd();
      // Keep the source path for later plugins (remark-micropython-run).
      node.data = { ...node.data, sourceFile: normalized.split(path.sep).join('/') };
      // Remove file= from meta
      const cleanedMeta = node.meta.replace(/(?:^|\s)file=\S+/, ' ').trim();
      if (cleanedMeta) {
        node.meta = cleanedMeta;
      } else {
        delete node.meta;
      }
    });
  };
}

module.exports = remarkCodeFile;
module.exports.resolveAllowedPath = resolveAllowedPath;
module.exports.stripSampleHeader = stripSampleHeader;
module.exports.stripSampleDocstring = stripSampleDocstring;
module.exports.PROGRAMME_SAMPLE = PROGRAMME_SAMPLE;
module.exports.addVersionLine = addVersionLine;
