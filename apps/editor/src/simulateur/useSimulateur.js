// The simulated board, for the whole application: like the link to the board
// (useCarte.js), it lives above the layout, because hiding a panel unmounts it. This hook
// only wires it to React.
import { useSyncExternalStore } from 'react';
import { creerJournal } from '../carte/journal.mjs';
import { creerCourbes } from '../courbes/donnees.mjs';
import { creerSimulateur } from './simulateur.mjs';

const creerWorker = () =>
  new Worker(new URL('./moteur.worker.mjs', import.meta.url), { type: 'module' });

const courbes = creerCourbes();
const journal = creerJournal();
let simulateur = null;

// isolation: that of the page, known before the application is mounted ('ok', 'cadre' or
// 'refusee'): the first one counts.
function obtenir(isolation) {
  simulateur ??= creerSimulateur({
    creerWorker,
    journal,
    courbes,
    isolation,
    base: new URL(`${import.meta.env.BASE_URL}simulateur/`, window.location.href).href,
  });
  return simulateur;
}

// Gives { simulateur, sortie, generation, courbes }. simulateur: the controller itself
// (simulateur.mjs), always the same object, whose changes render the component again; its
// image and its LED are to look at once a frame. sortie, generation: for the console.
export function useSimulateur(isolation) {
  const controleur = obtenir(isolation);
  useSyncExternalStore(controleur.abonner, () => controleur.version);
  const sortie = useSyncExternalStore(journal.abonner, () => journal.texte);
  return { simulateur: controleur, sortie, generation: journal.generation, courbes };
}
