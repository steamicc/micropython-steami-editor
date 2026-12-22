// The devices that a pupil may add to « Appareils voisins »: those of the site, from the
// pinned release of steamicc/steami-simulator-extensions (scripts/extensions.mjs), known before
// any of them is loaded, and those that the pupil has added (extensions.mjs).
//
// An entry: { id, nom, utile: { classes, modules } }. utile: the program needs it when it names
// one of these classes of steami, or imports one of these modules.
/* global __EXTENSIONS__ */
export const CATALOGUE = Object.freeze(
  typeof __EXTENSIONS__ === 'undefined' ? [] : __EXTENSIONS__.catalogue,
);

const commun = (a = [], b = []) => a.some((nom) => b.includes(nom));

// noms: { classes, modules } of the program (capteursUtilises.mjs), null when nobody read it.
export const estUtile = ({ utile }, noms) =>
  Boolean(noms) && (commun(utile?.classes, noms.classes) || commun(utile?.modules, noms.modules));

// The entries as the menu shows them: those that the program needs first, marked, in the
// same order otherwise.
export function ordonner(entrees, noms) {
  const marquees = entrees.map((e) => ({ ...e, utile: estUtile(e, noms) }));
  return [...marquees.filter((e) => e.utile), ...marquees.filter((e) => !e.utile)];
}
