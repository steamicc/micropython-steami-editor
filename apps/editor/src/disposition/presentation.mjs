// Presentation mode (the whole editor enlarged for a classroom projector),
// kept in localStorage.
import { stockageDuNavigateur } from '../stockageLocal.mjs';

export const CLE_PRESENTATION = 'steami-editeur.presentation.v1';
export const VERSION_PRESENTATION = 1;
export const PALIERS = [1.5, 2, 2.5, 3];
export const PRESENTATION_DEFAUT = Object.freeze({ actif: false, echelle: 2 });

export function lirePresentation(stockage = stockageDuNavigateur()) {
  let brut;
  try {
    brut = JSON.parse(stockage.getItem(CLE_PRESENTATION));
  } catch {
    return { ...PRESENTATION_DEFAUT };
  }
  if (brut === null || typeof brut !== 'object' || brut.version !== VERSION_PRESENTATION) {
    return { ...PRESENTATION_DEFAUT };
  }
  return {
    actif: typeof brut.actif === 'boolean' ? brut.actif : PRESENTATION_DEFAUT.actif,
    echelle: PALIERS.includes(brut.echelle) ? brut.echelle : PRESENTATION_DEFAUT.echelle,
  };
}

export function ecrirePresentation(etat, stockage = stockageDuNavigateur()) {
  try {
    stockage.setItem(CLE_PRESENTATION, JSON.stringify({ version: VERSION_PRESENTATION, ...etat }));
  } catch {
    // Storage full or forbidden: the mode is just not remembered.
  }
}

export function basculerPresentation(etat) {
  return { ...etat, actif: !etat.actif };
}

// sens: -1 or 1. Returns the same object at the bounds.
export function changerEchelle(etat, sens) {
  const i = PALIERS.indexOf(etat.echelle) + sens;
  if (i < 0 || i >= PALIERS.length) return etat;
  return { ...etat, echelle: PALIERS[i] };
}

export const echelleMin = (etat) => etat.echelle <= PALIERS[0];
export const echelleMax = (etat) => etat.echelle >= PALIERS[PALIERS.length - 1];
