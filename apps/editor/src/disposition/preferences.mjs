// Layout preferences (visible panels, their sizes, and the tabs of the
// left and bottom panels), kept in localStorage.
import { stockageDuNavigateur } from '../stockageLocal.mjs';

export const CLE_PREFERENCES = 'steami-editeur.disposition.v1';
export const VERSION_PREFERENCES = 1;
export const TAILLE_MIN = 10;
export const TAILLE_MAX = 60;

// bas: null until the student resizes the console, which then has the size of
// Disposition.jsx. 30 was the default before: nobody chose it.
const ANCIEN_BAS = 30;
// The same for the left panel, wider when its buttons had words.
const ANCIEN_GAUCHE = 22;

// The sizes, in %. simulateur: the height of the bottom panel when it shows the
// simulator, which needs more than the console; null like bas.
const TAILLES = Object.freeze({ gauche: 17, bas: null, droite: 26, simulateur: null });

export const PREFERENCES_DEFAUT = Object.freeze({
  gauche: true,
  bas: true,
  droite: true,
  tailles: TAILLES,
  // Without its tab (wide window), the console shows: miseEnPage.mjs.
  ongletBas: 'simulateur',
  ongletGauche: 'fichiers',
});

// Presentation mode (the classroom screen): the code first, the simulator beside it
// and the console below, no left panel. Its own set, so leaving it gives back the
// layout of the student.
export const CLE_PREFERENCES_PRESENTATION = 'steami-editeur.disposition-presentation.v1';
// The simulator takes at most this share (in %): the code keeps 55 % at least.
const DROITE_MAX_PRESENTATION = 45;

export const PREFERENCES_PRESENTATION_DEFAUT = Object.freeze({
  ...PREFERENCES_DEFAUT,
  gauche: false,
  droite: true,
  tailles: Object.freeze({ ...TAILLES, droite: 40 }),
  ongletBas: 'console',
});

const PANNEAUX = ['gauche', 'bas', 'droite'];
export const ONGLETS_BAS = ['simulateur', 'console', 'courbes', 'modules', 'analyseur'];
export const ONGLETS_GAUCHE = ['fichiers', 'exemples', 'reference'];

function copieDefaut(defaut) {
  return { ...defaut, tailles: { ...defaut.tailles } };
}

function taillePermise(valeur, defaut) {
  return Number.isFinite(valeur) && valeur >= TAILLE_MIN && valeur <= TAILLE_MAX ? valeur : defaut;
}

export function lirePreferences(stockage = stockageDuNavigateur(), { presentation = false } = {}) {
  const defaut = presentation ? PREFERENCES_PRESENTATION_DEFAUT : PREFERENCES_DEFAUT;
  const prefs = copieDefaut(defaut);
  let brut;
  try {
    brut = JSON.parse(
      stockage.getItem(presentation ? CLE_PREFERENCES_PRESENTATION : CLE_PREFERENCES),
    );
  } catch {
    return prefs;
  }
  if (brut === null || typeof brut !== 'object' || brut.version !== VERSION_PREFERENCES) {
    return prefs;
  }
  for (const panneau of PANNEAUX) {
    if (typeof brut[panneau] === 'boolean') prefs[panneau] = brut[panneau];
  }
  for (const [nom, valeur] of Object.entries(defaut.tailles)) {
    prefs.tailles[nom] = taillePermise(brut.tailles?.[nom], valeur);
  }
  if (presentation) prefs.tailles.droite = Math.min(prefs.tailles.droite, DROITE_MAX_PRESENTATION);
  if (prefs.tailles.bas === ANCIEN_BAS) prefs.tailles.bas = null;
  if (prefs.tailles.gauche === ANCIEN_GAUCHE) {
    prefs.tailles.gauche = PREFERENCES_DEFAUT.tailles.gauche;
  }
  if (ONGLETS_BAS.includes(brut.ongletBas)) prefs.ongletBas = brut.ongletBas;
  if (ONGLETS_GAUCHE.includes(brut.ongletGauche)) prefs.ongletGauche = brut.ongletGauche;
  return prefs;
}

export function ecrirePreferences(
  prefs,
  stockage = stockageDuNavigateur(),
  { presentation = false } = {},
) {
  try {
    stockage.setItem(
      presentation ? CLE_PREFERENCES_PRESENTATION : CLE_PREFERENCES,
      JSON.stringify({ version: VERSION_PREFERENCES, ...prefs }),
    );
  } catch {
    // Storage full or forbidden: the layout is just not remembered.
  }
}

export function basculer(prefs, panneau) {
  if (!PANNEAUX.includes(panneau)) throw new RangeError(`Panneau inconnu : ${panneau}`);
  return { ...prefs, [panneau]: !prefs[panneau] };
}

export function choisirOnglet(prefs, onglet) {
  if (!ONGLETS_BAS.includes(onglet)) throw new RangeError(`Onglet inconnu : ${onglet}`);
  return { ...prefs, ongletBas: onglet };
}

export function choisirOngletGauche(prefs, onglet) {
  if (!ONGLETS_GAUCHE.includes(onglet)) throw new RangeError(`Onglet inconnu : ${onglet}`);
  return { ...prefs, ongletGauche: onglet };
}

// Also shows the panel when it is hidden.
export function montrerOngletGauche(prefs, onglet) {
  return { ...choisirOngletGauche(prefs, onglet), gauche: true };
}
