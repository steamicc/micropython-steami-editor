// What shows on the page, and where the focus goes when it changes: the side panels,
// the bottom one, the panel opened over the code for lack of room. Without React nor
// DOM: useMiseEnPage.js wires it. creerMiseEnPage gives the first state, vueDe what to
// draw of it; every other function takes the state and gives the next one.
//
// The state:
// - prefs: what the student keeps (preferences.mjs);
// - libres: { gauche, droite }, the side panels that have their room (places.mjs);
// - dessus: the side panel opened over the code for lack of room, or null. Never
//   stored; forgotten as soon as it has its room again, its preference decides then;
// - agrandi: the bottom panel is asked for in the place of the code and of the side
//   panels. Never stored; what shows something there ends it;
// - focus: where the focus is to go, { cible, panneau }, or null. Another object each
//   time it is asked for. cible: 'editeur', 'apercu', 'onglet' (the one of the file
//   shown), 'dessus' (the panel over the code), 'bascule' (the button of panneau) or
//   'perdu' (back in the page, only if it is nowhere).
import { placer } from './places.mjs';
import {
  basculer as basculerPref,
  choisirOnglet,
  choisirOngletGauche,
  montrerOngletGauche,
} from './preferences.mjs';

// ongletGauche: the tab that the address asks for. In a narrow window the left panel
// stays folded, as it would cover what the address shows, and its preference does not
// change.
export function creerMiseEnPage({ prefs, libres, ongletGauche = null }) {
  const etat = { prefs, libres, dessus: null, agrandi: false, focus: null };
  if (!ongletGauche) return etat;
  const choisir = libres.gauche ? montrerOngletGauche : choisirOngletGauche;
  return { ...etat, prefs: choisir(prefs, ongletGauche) };
}

// What the page draws. places: see placer. visibles: the panels in view.
export function vueDe({ prefs, libres, dessus, agrandi: voulu }) {
  const agrandi = voulu && prefs.bas;
  // Nothing on the right yet: the place of the simulator to come (places.mjs,
  // Disposition.jsx). Its button and its shortcut come with it.
  const places = { ...placer({ libres, prefs, dessus }), droite: 'masque' };
  return {
    agrandi,
    places,
    visibles: { gauche: !agrandi && places.gauche !== 'masque', bas: prefs.bas },
  };
}

export const donnerFocus = (etat, cible) => ({ ...etat, focus: { cible } });

// The window changed.
export const changerLibres = (etat, libres) => ({
  ...etat,
  libres,
  dessus: etat.dessus && libres[etat.dessus] ? null : etat.dessus,
});

export const agrandir = (etat, agrandi) => (agrandi === etat.agrandi ? etat : { ...etat, agrandi });

export const changerTailles = (etat, tailles) => ({ ...etat, prefs: { ...etat.prefs, tailles } });

// The tabs, without showing their panel.
export const choisirBas = (etat, onglet) =>
  onglet === etat.prefs.ongletBas ? etat : { ...etat, prefs: choisirOnglet(etat.prefs, onglet) };
export const choisirGauche = (etat, onglet) =>
  onglet === etat.prefs.ongletGauche
    ? etat
    : { ...etat, prefs: choisirOngletGauche(etat.prefs, onglet) };

// Nothing when no panel is over the code: the focus stays where it is.
export const fermerDessus = (etat, cible, panneau = etat.dessus) =>
  etat.dessus ? { ...etat, dessus: null, focus: { cible, panneau } } : etat;

// For what names a hidden panel, or is to be read in it. onglet: the one of the left
// panel to show. focus: false when the panel puts it somewhere itself.
export function montrer(etat, panneau, { onglet = null, focus = true } = {}) {
  const suivant = { ...(onglet ? choisirGauche(etat, onglet) : etat), agrandi: false };
  if (suivant.libres[panneau]) {
    const montre = { ...suivant, prefs: { ...suivant.prefs, [panneau]: true } };
    return fermerDessus(montre, 'bascule', panneau);
  }
  return { ...suivant, dessus: panneau, focus: focus ? { cible: 'dessus' } : suivant.focus };
}

// From a button of the header or a shortcut. Without its room, the panel opens over the
// code and the preference does not change. The left panel beside the code takes the
// place of the right one over it.
export function basculer(etat, panneau) {
  // Hidden by the enlarged panel: asked for, it shows.
  if (vueDe(etat).agrandi && panneau !== 'bas') return montrer(etat, panneau);
  if (panneau === 'bas') {
    return { ...etat, agrandi: false, prefs: basculerPref(etat.prefs, panneau) };
  }
  if (etat.libres[panneau]) {
    const bascule = { ...etat, prefs: basculerPref(etat.prefs, panneau) };
    return fermerDessus(bascule, 'bascule', panneau);
  }
  return etat.dessus === panneau ? fermerDessus(etat, 'bascule') : montrer(etat, panneau);
}

// Escape: the same state when there is nothing to close.
export function echapper(etat) {
  if (etat.dessus) return fermerDessus(etat, 'bascule');
  return vueDe(etat).agrandi ? agrandir(etat, false) : etat;
}

// The code shows, for an answer to read in it: a panel over it makes way.
export const degagerCode = (etat) => fermerDessus(agrandir(etat, false), 'editeur');

// A dialog closed, or a line asked for: the focus goes to the project, and a panel over
// the code makes way, unless the focus has nothing to do in the code ('onglet': a file
// deleted).
export function rendreFocus(etat, cible) {
  const suivant = agrandir(etat, false);
  if (cible === 'onglet' && etat.dessus) return donnerFocus(suivant, 'dessus');
  return donnerFocus({ ...suivant, dessus: null }, cible);
}
