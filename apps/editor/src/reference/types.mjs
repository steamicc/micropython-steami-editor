// What a parameter of the API expects, to offer it first. Pure: no DOM, no program.
// A type only ranks the proposals: it hides no name of the program, and nothing is said
// to be a mistake because of it.
//
// typeDuParametre({ module, classe, nom }, parametre) -> name of a type | null: the only
//   way to the table PARAMETRES, that annotations in the API file could replace. nom:
//   none for the creation of an object, Pad(pad).
// TYPES: { name: { ferme, valeurs: [Valeur] } }, in the order shown. ferme: nothing else is
//   usually written there, so the list may open before any letter. Valeur:
//   { module, classe?, nom }: a constant, of a module or of a class,
//   { mot }: a word of Python, { texte, phrase }: a text, with its French sentence.
// PARAMETRES: { 'module.Class': { method: { parameter: type } } }, for the build to check
//   (scripts/controle-reference.mjs). '()': the creation of the object; '*': every method
//   that has this parameter.
const constantes = (noms, lieu) => noms.split(' ').map((nom) => ({ ...lieu, nom }));
const textes = (phrases) => Object.entries(phrases).map(([texte, phrase]) => ({ texte, phrase }));

// The texts (positions, faces, buttons) are not in the API file: the build cannot check
// them. at also takes (x, y), and face() a drawing: both are still written by hand.
export const TYPES = {
  couleur: {
    ferme: true,
    valeurs: constantes('RED GREEN BLUE YELLOW WHITE LIGHT GRAY DARK BLACK', {
      module: 'steami_screen',
    }),
  },
  couleurLed: {
    ferme: true,
    valeurs: constantes('RED GREEN BLUE', { module: 'steami', classe: 'Led' }),
  },
  position: {
    ferme: true,
    valeurs: textes({
      CENTER: 'Au centre.',
      N: 'En haut.',
      S: 'En bas.',
      E: 'À droite.',
      W: 'À gauche.',
      NE: 'En haut à droite.',
      NW: 'En haut à gauche.',
      SE: 'En bas à droite.',
      SW: 'En bas à gauche.',
    }),
  },
  expression: {
    ferme: true,
    valeurs: textes({
      happy: 'Content.',
      sad: 'Triste.',
      surprised: 'Surpris.',
      sleeping: 'Endormi.',
      angry: 'En colère.',
      love: 'Amoureux.',
      skull: 'Tête de mort.',
    }),
  },
  bouton: {
    ferme: true,
    valeurs: textes({
      A: 'Le bouton A.',
      B: 'Le bouton B.',
      MENU: 'Le bouton MENU.',
      UP: 'La croix, vers le haut.',
      DOWN: 'La croix, vers le bas.',
      LEFT: 'La croix, vers la gauche.',
      RIGHT: 'La croix, vers la droite.',
    }),
  },
  pastille: {
    ferme: true,
    valeurs: constantes('PAD_P24 PAD_P25 PAD_P28 PAD_P29', { module: 'steami' }),
  },
  geste: {
    ferme: true,
    valeurs: constantes('LEFT RIGHT UP DOWN NEAR FAR NONE', {
      module: 'steami',
      classe: 'Gesture',
    }),
  },
  booleen: { ferme: false, valeurs: [{ mot: 'True' }, { mot: 'False' }] },
};

const ECRAN = {
  '*': { color: 'couleur', fill: 'booleen', compact: 'booleen' },
  text: { at: 'position' },
  value: { at: 'position' },
  face: { expression: 'expression' },
};
const BOUTON = { name: 'bouton' };
const LED = { color: 'couleurLed' };

export const PARAMETRES = {
  'steami.Screen': ECRAN,
  'steami_screen.Screen': ECRAN,
  'steami.Led': { on: LED, off: LED, toggle: LED },
  'steami.Buttons': {
    is_pressed: BOUTON,
    was_pressed: BOUTON,
    was_released: BOUTON,
    get_presses: BOUTON,
  },
  'steami.Pad': { '()': { pad: 'pastille' }, set_input: { pullup: 'booleen' } },
  'steami.Gesture': { name: { direction: 'geste' } },
  'steami.Compass': { calibrate: { save: 'booleen' } },
  'steami.Magnetometer': { calibrate: { save: 'booleen' } },
  'steami.Radio': { '*': { on: 'booleen' } },
};

const propre = (objet, nom) => (objet && Object.hasOwn(objet, nom) ? objet[nom] : null);

export function typeDuParametre({ module, classe, nom = '()' }, parametre) {
  const methodes = propre(PARAMETRES, `${module}.${classe}`);
  return (
    propre(propre(methodes, nom), parametre) ??
    (nom === '()' ? null : propre(propre(methodes, '*'), parametre))
  );
}
