// The messages under the header show one at a time, the most important first:
// closing one shows the next.
const ORDRE = ['avis', 'conflit', 'erreur', 'lectureSeule', 'conseil', 'preliminaire'];

// presents: { [message]: true when it is to show and not closed }.
export function messageAffiche(presents) {
  return ORDRE.find((message) => presents[message]) ?? null;
}

// The preview notice, once closed, stays closed in this browser. Another key
// when its text says something new.
export const CLE_PRELIMINAIRE = 'steami-editeur.preliminaire.v1';

export function preliminaireVu(stockage = globalThis.localStorage) {
  try {
    return stockage.getItem(CLE_PRELIMINAIRE) !== null;
  } catch {
    // Storage blocked: show it; closing it then lasts until the page is left.
    return false;
  }
}

export function marquerPreliminaireVu(stockage = globalThis.localStorage) {
  try {
    stockage.setItem(CLE_PRELIMINAIRE, '1');
  } catch {
    // Nothing to do.
  }
}
