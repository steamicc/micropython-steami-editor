// The devices that a pupil may add to « Appareils voisins »: those of the site, from the
// pinned release of steamicc/steami-simulator-extensions (scripts/extensions.mjs), known before
// any of them is loaded, and those that the pupil has added (extensions.mjs).
//
// An entry: { id, nom, utile: { classes, fonctions, modules }, branchements }. branchements: the
// names of the connections that it asks for (branchements/). utile: the program needs it when
// it names one of these classes of steami, calls one of these functions or methods, whatever
// the object, or imports one of these modules.
/* global __EXTENSIONS__ */
export const CATALOGUE = Object.freeze(
  typeof __EXTENSIONS__ === 'undefined' ? [] : __EXTENSIONS__.catalogue,
);

// Those of « Appareils voisins »: a device that only has Jacdac modules is no neighbour.
export const estVoisin = ({ branchements }) =>
  branchements.length === 0 || branchements.some((nom) => nom !== 'jacdac');

const commun = (a = [], b = []) => a.some((nom) => b.includes(nom));

const GENRES = ['classes', 'fonctions', 'modules'];

// noms: { classes, fonctions, modules } of the program (capteursUtilises.mjs), null when nobody read it.
export const estUtile = ({ utile }, noms) =>
  Boolean(noms) && GENRES.some((genre) => commun(utile?.[genre], noms[genre]));

// The entries as the menu shows them: those that the program needs first, marked, in the
// same order otherwise.
export function ordonner(entrees, noms) {
  const marquees = entrees.map((e) => ({ ...e, utile: estUtile(e, noms) }));
  return [...marquees.filter((e) => e.utile), ...marquees.filter((e) => !e.utile)];
}
