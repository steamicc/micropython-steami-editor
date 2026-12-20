// Where the side panels go, from the width of the window. Too narrow, they leave
// their room to the code: the right one first, then the left one. Without room, the
// left one opens over the code; the right one, the simulator, is a tab of the bottom
// panel (miseEnPage.mjs).

// In pixels, a first estimate. The left panel has its room from this width...
export const LARGEUR_GAUCHE = 800;
// ... and the right one above this one.
export const LARGEUR_DROITE = 1100;

const A_SA_PLACE = {
  gauche: (largeur) => largeur >= LARGEUR_GAUCHE,
  bas: () => true,
  droite: (largeur) => largeur > LARGEUR_DROITE,
};

// Whether the preference of the student decides for this panel.
export function aSaPlace(largeur, panneau) {
  if (!Object.hasOwn(A_SA_PLACE, panneau)) throw new RangeError(`Panneau inconnu : ${panneau}`);
  return A_SA_PLACE[panneau](largeur);
}

// libres: { gauche, droite }, from aSaPlace; dessus: the panel opened over the code
// ('gauche'), or null. Gives 'cote' (beside the code), 'dessus' (over it) or 'masque'
// for each side panel.
export function placer({ libres, prefs, dessus }) {
  const cote = (panneau) => (prefs[panneau] ? 'cote' : 'masque');
  return {
    gauche: libres.gauche ? cote('gauche') : dessus === 'gauche' ? 'dessus' : 'masque',
    droite: libres.droite ? cote('droite') : 'masque',
  };
}
