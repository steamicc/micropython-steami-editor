// The Jacdac modules plugged for a program, decided from its files when it starts: those of
// the kinds that it names, two of a kind when it makes two objects of it or chooses twice;
// the six of kit A for a program that only lists them with devices(); none for a program
// that does not import jacdac. Those that extensions bring: extensions/duSite.mjs.
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { EMPLACEMENTS, GENRES } from './puces/jacdac.mjs';

const PRODUITS = TEXTES.simulateurJacdac.produits;

// How many modules the objects that a program makes of a class need, once it names it. appels: those
// of its files (lireProjet() of lecture.mjs).
export function nombreDObjets(appels, classe) {
  const objets = appels.filter(
    ({ nom, sur }) => nom === classe || (nom === 'choose' && sur === classe),
  );
  return Math.min(2, Math.max(1, objets.length));
}

// lus: the files of the program (lireProjet() of lecture.mjs). autres: the classes of the modules
// that extensions of the site bring: a program that names one does not only list them. Gives keys
// of EMPLACEMENTS, in their order.
export function modulesDuProgramme(lus, { autres = [] } = {}) {
  if (!lus.some(({ modules }) => modules.some((m) => m.startsWith('jacdac')))) return [];
  const appels = lus.flatMap((lu) => lu.appels);
  const nombres = {};
  for (const genre of Object.keys(GENRES)) {
    if (!lus.some(({ noms }) => noms.has(genre))) continue;
    nombres[genre] = nombreDObjets(appels, genre);
  }
  const nomme =
    Object.keys(nombres).length > 0 ||
    lus.some(({ jacdac }) => jacdac.some((nom) => autres.includes(nom)));
  if (!nomme && appels.some(({ nom }) => nom === 'devices')) {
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
