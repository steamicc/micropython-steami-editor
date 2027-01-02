// What shows on the page, and where the focus goes when it changes: the side panels,
// the bottom one, the panel opened over the code for lack of room. Without React nor
// DOM: useMiseEnPage.js wires it. creerMiseEnPage gives the first state, vueDe what to
// draw of it; every other function takes the state and gives the next one.
//
// The state:
// - prefs: what the student keeps (preferences.mjs);
// - libres: { gauche, droite }, the side panels that have their room (places.mjs);
// - dessus: 'gauche' when that panel is opened over the code for lack of room, or null.
//   Never stored; forgotten as soon as it has its room again, its preference decides then;
// - rouvrir: the next run in the simulator shows its tab, at the bottom of a narrow
//   window: the student chose no other one since the page opened;
// - agrandi: the bottom panel is asked for in the place of the code and of the side
//   panels. Never stored; what shows something there ends it;
// - focus: where the focus is to go, { cible, panneau }, or null. Another object each
//   time it is asked for. cible: 'editeur', 'apercu', 'onglet' (the one of the file
//   shown), 'dessus' (the panel over the code), 'bascule' (the button of panneau) or
//   'perdu' (back in the page, only if it is nowhere).
//
// The right panel is the simulator. Without its room, it is the first tab of the bottom
// panel instead, and never over the code.
import { placer } from './places.mjs';
import {
  ONGLETS_BAS,
  basculer as basculerPref,
  choisirOnglet,
  choisirOngletGauche,
  montrerOngletGauche,
} from './preferences.mjs';

// ongletGauche: the tab that the address asks for. In a narrow window the left panel
// stays folded, as it would cover what the address shows, and its preference does not
// change.
export function creerMiseEnPage({ prefs, libres, ongletGauche = null }) {
  const etat = { prefs, libres, dessus: null, agrandi: false, rouvrir: true, focus: null };
  if (!ongletGauche) return etat;
  const choisir = libres.gauche ? montrerOngletGauche : choisirOngletGauche;
  return { ...etat, prefs: choisir(prefs, ongletGauche) };
}

const SIMULATEUR = 'simulateur';
const ONGLETS_SANS_SIMULATEUR = ONGLETS_BAS.filter((onglet) => onglet !== SIMULATEUR);

const ongletBasVu = ({ prefs, libres }) =>
  libres.droite && prefs.ongletBas === SIMULATEUR ? 'console' : prefs.ongletBas;
// The tab of the simulator is the one chosen at the bottom.
const simulateurEnBas = (etat) => ongletBasVu(etat) === SIMULATEUR;

// What the page draws. places: see placer. visibles: the panels in view. ongletsBas: the
// tabs of the bottom panel, ongletBas: the one that shows.
export function vueDe(etat) {
  const { prefs, libres, dessus } = etat;
  const agrandi = etat.agrandi && prefs.bas;
  const places = placer({ libres, prefs, dessus });
  return {
    agrandi,
    places,
    visibles: {
      gauche: !agrandi && places.gauche !== 'masque',
      bas: prefs.bas,
      droite: !agrandi && places.droite !== 'masque',
    },
    ongletsBas: libres.droite ? ONGLETS_SANS_SIMULATEUR : ONGLETS_BAS,
    ongletBas: ongletBasVu(etat),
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
const mettreEnBas = (etat, onglet) =>
  onglet === ongletBasVu(etat) ? etat : { ...etat, prefs: choisirOnglet(etat.prefs, onglet) };
export function choisirBas(etat, onglet) {
  const suivant = mettreEnBas(etat, onglet);
  // Only where the tab of the simulator could be chosen.
  const tient = !etat.libres.droite && onglet !== SIMULATEUR;
  return tient && etat.rouvrir ? { ...suivant, rouvrir: false } : suivant;
}

const ouvrirBas = (etat) =>
  etat.prefs.bas ? etat : { ...etat, prefs: { ...etat.prefs, bas: true } };

const montrerDroite = (etat) => {
  const reduit = agrandir(etat, false);
  return reduit.prefs.droite ? reduit : { ...reduit, prefs: { ...reduit.prefs, droite: true } };
};

// For an error to read there, or input() when the bottom panel is closed.
export function montrerConsole(etat) {
  const rouvrir = etat.rouvrir || simulateurEnBas(etat);
  const suivant = ouvrirBas(mettreEnBas(etat, 'console'));
  return rouvrir === etat.rouvrir ? suivant : { ...suivant, rouvrir };
}

// A program waits for input(): open the bottom panel on the console if it was hidden,
// without tearing away an already visible tab (such as the simulator on a narrow window).
export function montrerEntree(etat) {
  return etat.prefs.bas ? etat : montrerConsole(etat);
}

// A run starts. cible: 'simulateur' or 'carte' (simulateur/cible.mjs). Reveal the panel
// that shows its output when hidden, without stealing focus or replacing another tab the
// student chose (Curves, Analyser, Modules).
export function lancer(etat, cible) {
  if (cible === 'carte') return simulateurEnBas(etat) ? montrerConsole(etat) : ouvrirBas(etat);
  if (etat.libres.droite) return montrerDroite(etat);
  return ouvrirBas(etat.rouvrir ? mettreEnBas(etat, SIMULATEUR) : etat);
}

// Explicit target choice in ChoixCible. Picking the simulator reveals its panel if hidden;
// picking the board leaves the right simulator panel as it is on a wide window and leaves
// the simulator tab for the console on a narrow one.
export function choisirCible(etat, cible) {
  if (cible === 'carte') {
    if (!simulateurEnBas(etat)) return etat;
    const suivant = mettreEnBas(etat, 'console');
    return suivant.rouvrir ? suivant : { ...suivant, rouvrir: true };
  }
  if (etat.libres.droite) return montrerDroite(etat);
  const montrerSimu = !etat.prefs.bas || ongletBasVu(etat) === 'console' || etat.rouvrir;
  return ouvrirBas(montrerSimu ? mettreEnBas(etat, SIMULATEUR) : etat);
}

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
  if (panneau === 'droite' && !suivant.libres.droite) {
    const prefs = { ...choisirOnglet(suivant.prefs, SIMULATEUR), bas: true };
    return { ...suivant, prefs };
  }
  if (suivant.libres[panneau]) {
    const montre = { ...suivant, prefs: { ...suivant.prefs, [panneau]: true } };
    return fermerDessus(montre, 'bascule', panneau);
  }
  return { ...suivant, dessus: panneau, focus: focus ? { cible: 'dessus' } : suivant.focus };
}

// From a button of the header or a shortcut. Without its room, the left panel opens over
// the code and the preference does not change.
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
