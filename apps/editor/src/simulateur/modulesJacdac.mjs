// The Jacdac modules plugged for a program, decided from its files when it starts: those of
// the kinds that it names, two of a kind when it makes two objects of it or chooses twice;
// the six of kit A for a program that only lists them with devices(); none for a program
// that does not import jacdac.
import { TEXTES } from '../textes/fr.mjs';
import { EMPLACEMENTS, GENRES } from './puces/jacdac.mjs';

const PRODUITS = TEXTES.simulateurJacdac.produits;

// The comments and the texts of Python: what is left is code.
const NON_CODE = /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g;
const IMPORT = /^[ \t]*(?:from[ \t]+jacdac\w*[ \t]+import\b|import[ \t]+[^\n]*\bjacdac\w*)/m;

const compter = (code, motif) => (code.match(motif) ?? []).length;

// fichiers: [{ nom, contenu }]. Gives keys of EMPLACEMENTS, in their order.
export function modulesDuProgramme(fichiers) {
  const code = fichiers
    .filter(({ nom }) => nom.endsWith('.py'))
    .map(({ contenu }) => contenu.replace(NON_CODE, ''))
    .join('\n');
  if (!IMPORT.test(code)) return [];
  const nombres = {};
  for (const genre of Object.keys(GENRES)) {
    if (!new RegExp(`\\b${genre}\\b`).test(code)) continue;
    const appels =
      compter(code, new RegExp(`\\b${genre}\\s*\\(`, 'g')) +
      compter(code, new RegExp(`\\b${genre}\\s*\\.\\s*choose\\s*\\(`, 'g'));
    nombres[genre] = Math.min(2, Math.max(1, appels));
  }
  if (Object.keys(nombres).length === 0 && /\bdevices\s*\(/.test(code)) {
    for (const genre of Object.keys(GENRES)) nombres[genre] = 1;
  }
  return EMPLACEMENTS.filter(({ genre, numero }) => numero <= (nombres[genre] ?? 0)).map(
    ({ cle }) => cle,
  );
}

// cles: of EMPLACEMENTS -> their names in the panel: 'Slider', or 'Slider 1' and 'Slider 2'.
export function nomsDesModules(cles) {
  const noms = {};
  for (const cle of cles) {
    const { genre, numero } = EMPLACEMENTS.find((e) => e.cle === cle);
    const deux = cles.some((c) => c !== cle && c.startsWith(genre));
    noms[cle] = deux ? `${PRODUITS[genre]} ${numero}` : PRODUITS[genre];
  }
  return noms;
}
