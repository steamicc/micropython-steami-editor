// The devices that a pupil may add to « Appareils voisins », each an extension: a module of its
// own, loaded when the device is added. To add a kind: its folder here, and one entry. What an
// extension exports, and what it receives, is in ../appareils.mjs.
//
// id: for the code. nom: on the screen. utile({ modules, classes }): whether the program needs
// it, from the modules that it imports and the classes of steami that it names
// (../capteursUtilises.mjs). charger(): the extension.
import { TEXTES } from '../../textes/fr.mjs';

export const CATALOGUE = Object.freeze([
  {
    id: 'carte-radio',
    nom: TEXTES.simulateurCarteRadio.nom,
    utile: ({ classes }) => classes.includes('Radio'),
    charger: () => import('./carte-radio/index.js'),
  },
]);

// The ids of those that the program needs.
export const appareilsUtiles = (lu, catalogue = CATALOGUE) =>
  catalogue.filter(({ utile }) => utile(lu)).map(({ id }) => id);

// The entries as the menu shows them: [{ id, nom, utile }], those that the program needs
// first, in the order of the catalogue otherwise.
export function menuDesAppareils(utiles, catalogue = CATALOGUE) {
  const entrees = catalogue.map(({ id, nom }) => ({ id, nom, utile: utiles.includes(id) }));
  return [...entrees.filter((e) => e.utile), ...entrees.filter((e) => !e.utile)];
}
