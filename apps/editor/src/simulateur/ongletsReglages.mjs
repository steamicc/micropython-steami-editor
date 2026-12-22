// The tabs under the simulated board: what the program is given (the sensors, the pins, the
// Jacdac modules), who the radio hears, what the DAPLink chip keeps.
export const ONGLETS_REGLAGES = ['capteurs', 'voisins', 'fichiers'];

// Those that have something to show: with the sensors alone, there is no row of tabs.
export const ongletsPresents = ({ voisins, stockage }) =>
  ONGLETS_REGLAGES.filter((o) => ({ capteurs: true, voisins, fichiers: stockage })[o]);

// The most useful one for a program (programme: see useCapteursUtilises.js, null or undefined
// when it is not read). Only what is read in its text counts: a run does not change the tab.
function ongletUtile(programme) {
  if (!programme || programme.capteurs.length > 0 || programme.jacdac) return 'capteurs';
  if (programme.radio) return 'voisins';
  return programme.fichierUsb ? 'fichiers' : 'capteurs';
}

// choix: { cle, onglet }, the tab that the user chose, for the project cle only: another one
// has its most useful tab again.
export function ongletMontre({ presents, programme, choix, cle }) {
  if (choix && choix.cle === cle && presents.includes(choix.onglet)) return choix.onglet;
  const utile = ongletUtile(programme);
  return presents.includes(utile) ? utile : 'capteurs';
}
