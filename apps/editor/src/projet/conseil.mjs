// The first-launch tip is shown once: closing it is remembered in localStorage.
export const CLE_CONSEIL = 'steami-editeur.conseil.v1';

export function conseilDejaVu(stockage = globalThis.localStorage) {
  try {
    return stockage.getItem(CLE_CONSEIL) !== null;
  } catch {
    // Storage blocked: do not nag at every load.
    return true;
  }
}

export function marquerConseilVu(stockage = globalThis.localStorage) {
  try {
    stockage.setItem(CLE_CONSEIL, '1');
  } catch {
    // Nothing to do.
  }
}
