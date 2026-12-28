// Données du composant <Blocs> (@steamicc/docusaurus-steami/blocs) : lit le manifeste
// static/blocs/blocs.json ({ "<page>/<exemple>": { page, source, empreinte,
// interfaces } }, une entrée par sample de micropython-steami-sample cité par
// <Blocs sample="…">) et le code MicroPython régénéré de chaque
// static/blocs/<page>__<exemple>.py, puis les publie en données globales
// (usePluginData('wiki-blocs')), par chemin de sample. Manifeste absent :
// données vides.
//
// Lit aussi le manifeste des blocs isolés du composant <Bloc>
// (src/components/Bloc) : static/blocs/blocs-isoles.json ({ "<type>": {
// interfaces, texte, page } }, une entrée par type Blockly cité par
// <Bloc type="…">, image static/blocs/bloc__<type>.svg), publié sous la clé
// blocsIsoles, avec la taille naturelle de chaque image. Manifeste absent :
// aucun bloc isolé.
const fs = require('node:fs');
const path = require('node:path');

/** Chemin d'un sample : `<page>/<exemple>` (dossier examples/<page>/<exemple>/). */
const SAMPLE_VALIDE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Nom (sans extension) des produits d'un sample : `carte/version` → `carte__version`. */
function fichierBlocs(sample) {
  return sample.replace('/', '__');
}

/** Type Blockly d'un bloc isolé (<Bloc type="…">) : lettres, chiffres et soulignés. */
const TYPE_VALIDE = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Nom (sans extension) de l'image d'un bloc isolé : `display_steami_show` → `bloc__display_steami_show`. */
function fichierBloc(type) {
  return `bloc__${type}`;
}

/** Taille naturelle (px) d'un SVG de bloc : attributs width et height de la balise <svg>. */
function tailleSvg(svg) {
  const balise = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
  const attribut = (nom) => Number(new RegExp(`\\s${nom}="([\\d.]+)"`).exec(balise)?.[1]);
  return { largeur: attribut('width'), hauteur: attribut('height') };
}

// Manifeste des blocs isolés, chaque entrée complétée par la taille naturelle
// de son image (largeur, hauteur : le composant garde l'échelle de l'éditeur).
// Absent (ENOENT) → aucun bloc ; JSON invalide, clé qui n'est pas un type
// Blockly, image manquante ou sans taille → échec du build.
function lireBlocsIsoles(dossier) {
  const manifeste = path.join(dossier, 'blocs-isoles.json');
  let texte;
  try {
    texte = fs.readFileSync(manifeste, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
  let liste;
  try {
    liste = JSON.parse(texte);
  } catch (err) {
    throw new Error(`${manifeste} : JSON invalide (${err.message})`);
  }
  for (const type of Object.keys(liste)) {
    if (!TYPE_VALIDE.test(type)) {
      throw new Error(`${manifeste} : clé « ${type} » invalide, attendu un type de bloc`);
    }
    const svg = path.join(dossier, `${fichierBloc(type)}.svg`);
    let image;
    try {
      image = fs.readFileSync(svg, 'utf-8');
    } catch (err) {
      if (err.code === 'ENOENT') throw new Error(`${svg} manquant (déclaré dans ${manifeste})`);
      throw err;
    }
    const taille = tailleSvg(image);
    if (!(taille.largeur > 0 && taille.hauteur > 0)) {
      throw new Error(`${svg} : attributs width et height de <svg> manquants`);
    }
    liste[type] = { ...liste[type], ...taille };
  }
  return liste;
}

// Lit le manifeste et les produits de chaque programme ; seul un manifeste
// absent (ENOENT) donne des données vides. Un JSON invalide, une clé qui n'est
// pas un chemin de sample ou un .py / .svg manquant fait échouer le build, avec
// le chemin dans le message.
function lireBlocs(dossier) {
  const manifeste = path.join(dossier, 'blocs.json');
  let texte;
  try {
    texte = fs.readFileSync(manifeste, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT')
      return { manifeste: {}, codes: {}, blocsIsoles: lireBlocsIsoles(dossier) };
    throw err;
  }
  let liste;
  try {
    liste = JSON.parse(texte);
  } catch (err) {
    throw new Error(`${manifeste} : JSON invalide (${err.message})`);
  }
  const codes = {};
  for (const sample of Object.keys(liste)) {
    if (!SAMPLE_VALIDE.test(sample)) {
      throw new Error(`${manifeste} : clé « ${sample} » invalide, attendu <page>/<exemple>`);
    }
    const py = path.join(dossier, `${fichierBlocs(sample)}.py`);
    const svg = path.join(dossier, `${fichierBlocs(sample)}.svg`);
    if (!fs.existsSync(svg)) {
      throw new Error(`${svg} manquant (déclaré dans ${manifeste})`);
    }
    try {
      codes[sample] = fs.readFileSync(py, 'utf-8');
    } catch (err) {
      if (err.code === 'ENOENT') throw new Error(`${py} manquant (déclaré dans ${manifeste})`);
      throw err;
    }
  }
  return { manifeste: liste, codes, blocsIsoles: lireBlocsIsoles(dossier) };
}

/**
 * Programmes qui ont une version MakeCode : { "<page>/<exemple>": { largeur, hauteur } }, la taille
 * de leur image. Leur code n'y est pas, pour ne pas le charger dans toutes les pages : le composant
 * lit static/blocs/makecode/<page>__<exemple>.ts à la demande. Manifeste absent : aucun.
 */
function lireMakeCode(dossier) {
  const manifeste = path.join(dossier, 'makecode', 'manifeste.json');
  if (!fs.existsSync(manifeste)) return {};
  const { programmes } = JSON.parse(fs.readFileSync(manifeste, 'utf-8'));
  return Object.fromEntries(
    Object.keys(programmes).map((sample) => {
      if (!SAMPLE_VALIDE.test(sample)) {
        throw new Error(`${manifeste} : clé « ${sample} » invalide, attendu <page>/<exemple>`);
      }
      const base = path.join(dossier, 'makecode', fichierBlocs(sample));
      for (const fichier of [`${base}.svg`, `${base}.ts`]) {
        if (!fs.existsSync(fichier)) {
          throw new Error(`${fichier} manquant (déclaré dans ${manifeste})`);
        }
      }
      const taille = tailleSvg(fs.readFileSync(`${base}.svg`, 'utf-8'));
      if (!(taille.largeur > 0 && taille.hauteur > 0)) {
        throw new Error(`${base}.svg : attributs width et height de <svg> manquants`);
      }
      return [sample, taille];
    }),
  );
}

module.exports = function pluginBlocs(context) {
  const dossier = path.join(context.siteDir, 'static', 'blocs');
  return {
    name: 'wiki-blocs',
    async loadContent() {
      return { ...lireBlocs(dossier), makecode: lireMakeCode(dossier) };
    },
    async contentLoaded({ content, actions }) {
      actions.setGlobalData(content);
    },
    getPathsToWatch() {
      return [dossier];
    },
  };
};
module.exports.lireBlocs = lireBlocs;
module.exports.lireMakeCode = lireMakeCode;
module.exports.fichierBlocs = fichierBlocs;
module.exports.SAMPLE_VALIDE = SAMPLE_VALIDE;
module.exports.lireBlocsIsoles = lireBlocsIsoles;
module.exports.fichierBloc = fichierBloc;
module.exports.TYPE_VALIDE = TYPE_VALIDE;
