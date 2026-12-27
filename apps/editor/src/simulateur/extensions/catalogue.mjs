// The devices that a pupil may add to the simulated board: those of the site, from the
// pinned release of steamicc/steami-simulator-extensions (scripts/extensions.mjs), known before
// any of them is loaded, and those that the pupil has added (extensions.mjs).
//
// An entry: { id, nom, utile: { classes, fonctions, modules }, branchements }. branchements: the
// names of the connections that it asks for (branchements/). utile: the program needs it when
// it names one of these classes of steami, or of jacdac for an entry with that connection, calls
// one of these functions or methods, whatever the object, or imports one of these modules.
// utile.parObjet: true for a module that serves one object, a program that makes two of them needs
// two (duSite.mjs); else it is not there.
// utile.avec: the classes of jacdac whose modules this one goes with, as a power module with a relay;
// else it is not there.
/* global __EXTENSIONS__ */
export const CATALOGUE = Object.freeze(
  typeof __EXTENSIONS__ === 'undefined' ? [] : __EXTENSIONS__.catalogue,
);

// The menu that offers a device: 'jacdac', « Modules Jacdac », as soon as it has such a module, its
// radio with it; else 'voisins', « Appareils voisins ».
export const placeDe = ({ branchements }) =>
  branchements?.includes('jacdac') ? 'jacdac' : 'voisins';

// The title under which a device of the list (appareils.mjs) shows, null for none: that of its menu,
// but one that has a radio too is a neighbour for a program that uses the radio without jacdac.
// jacdac, radio: whether the program uses them.
export function lieuDe({ place, adresse }, { jacdac, radio }) {
  if (place !== 'jacdac' || jacdac) return place;
  return radio && adresse ? 'voisins' : null;
}

// The classes of jacdac that an entry, or a device of the list, brings a module for.
export const classesJacdac = (entree) =>
  (placeDe(entree) === 'jacdac' && entree.utile?.classes) || [];

// Those of them that a program names; whether there is one. nommees: noms.jacdac of the program.
export const classesNommees = (entree, nommees = []) =>
  classesJacdac(entree).filter((nom) => nommees.includes(nom));
export const estNomme = (entree, nommees) => classesNommees(entree, nommees).length > 0;

const commun = (a = [], b = []) => a.some((nom) => b.includes(nom));

// Whether a module goes with one of a class that the program names.
const accompagne = (entree, nommees = []) =>
  placeDe(entree) === 'jacdac' && commun(entree.utile?.avec, nommees);

// These names, and the classes of the modules that go with them: a program that names Relay needs a
// module for PowerModule too.
export const avecCompagnons = (catalogue, nommees = []) => [
  ...new Set([
    ...nommees,
    ...catalogue.filter((e) => accompagne(e, nommees)).flatMap(classesJacdac),
  ]),
];

const GENRES = ['classes', 'fonctions', 'modules'];

// noms: { classes, fonctions, modules, jacdac } of the program (capteursUtilises.mjs), null when
// nobody read it.
export const estUtile = (entree, noms) =>
  Boolean(noms) &&
  (GENRES.some((genre) => commun(entree.utile?.[genre], noms[genre])) ||
    estNomme(entree, noms.jacdac) ||
    accompagne(entree, noms.jacdac));

// The entries as the menu shows them: those that the program needs first, marked, in the
// same order otherwise.
export function ordonner(entrees, noms) {
  const marquees = entrees.map((e) => ({ ...e, utile: estUtile(e, noms) }));
  return [...marquees.filter((e) => e.utile), ...marquees.filter((e) => !e.utile)];
}
