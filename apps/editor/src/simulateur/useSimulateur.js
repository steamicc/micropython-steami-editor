// The simulated board, for the whole application: like the link to the board
// (useCarte.js), it lives above the layout, because hiding a panel unmounts it. This hook
// only wires it to React.
import { useSyncExternalStore } from 'react';
import { creerJournal } from '../carte/journal.mjs';
import { useLigne } from '../carte/useLigne.js';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { marquage, marquagePas, nomPris } from '../observation/marques.mjs';
import { creerGardees } from './extensions/gardees.mjs';
import { creerSimulateur } from './simulateur.mjs';
import { creerVoisinage } from './voisinage.mjs';

const creerWorker = () =>
  new Worker(new URL('./moteur.worker.mjs', import.meta.url), { type: 'module' });

// The air of the radio: every tab of the editor in this browser, each a board.
const CANAL_RADIO = 'steami-radio';
const ouvrirCanal = () =>
  typeof BroadcastChannel === 'function' ? new BroadcastChannel(CANAL_RADIO) : null;

// Beyond, an extension of the site cannot be loaded: a network that accepts the request and sends
// nothing. It is said, and the next run tries again.
const DELAI_EXTENSION_MS = 8000;

// The text of an extension of the site (scripts/extensions.mjs), that of its pinned release.
async function lireExtensionDuSite(id) {
  const { version } = __EXTENSIONS__;
  const reponse = await fetch(`${import.meta.env.BASE_URL}extensions/${id}.mjs?v=${version}`, {
    signal: AbortSignal.timeout(DELAI_EXTENSION_MS),
  });
  if (!reponse.ok) throw new Error(`extension ${id}: ${reponse.status}`);
  return reponse.text();
}

const courbes = creerCourbes();
const journal = creerJournal();
let simulateur = null;

// isolation: that of the page, known before the application is mounted ('ok', 'cadre' or
// 'refusee'): the first one counts.
function obtenir(isolation) {
  if (simulateur) return simulateur;
  simulateur = creerSimulateur({
    creerWorker,
    journal,
    courbes,
    isolation,
    marquage,
    marquagePas,
    nomPris,
    base: new URL(`${import.meta.env.BASE_URL}simulateur/`, window.location.href).href,
    chargerLecture: () => import('./capteursUtilises.mjs'),
    air: (simule) =>
      creerVoisinage({
        ...simule,
        ouvrirCanal,
        extensions: { lireSite: lireExtensionDuSite, gardees: creerGardees() },
      }),
  });
  // Silence, and the other tabs hear at once that its board is gone.
  window.addEventListener('pagehide', simulateur.fermer, { once: true });
  return simulateur;
}

// Gives { simulateur, sortie, generation, courbes, saisie }. simulateur: the controller itself
// (simulateur.mjs), always the same object, whose changes render the component again; its
// image and its LED are to look at once a frame. sortie, generation, saisie: for the console.
export function useSimulateur(isolation) {
  const controleur = obtenir(isolation);
  useSyncExternalStore(controleur.abonner, () => controleur.version);
  const sortie = useSyncExternalStore(journal.abonner, () => journal.texte);
  const ligne = useLigne(controleur.proposition, controleur.commander);
  const saisie = {
    ...{ etat: controleur.saisie, simulee: true, ...ligne },
    onCtrlC: controleur.interrompre,
    onCtrlD: controleur.redemarrer,
  };
  return { simulateur: controleur, sortie, generation: journal.generation, courbes, saisie };
}
