// The Jacdac connection of a description of kit A, in the page and without waiting: the harness of
// the extensions (harnais.jacdac.js) and their connection (branchements/jacdac.mjs), which call each
// other instead of sending messages.
import '../extensions/harnais.jacdac.js';
import { LIMITES_JACDAC, creerBranchementJacdac } from '../extensions/branchements/jacdac.mjs';
import { SERVICES_KIT_A } from './servicesKitA.mjs';

function fonction(fn, nom) {
  if (typeof fn !== 'function') throw new TypeError(`${nom} : une fonction est attendue`);
  return fn;
}

// externes: creerModulesExternes(). tour: creerTour(). nom: that of the description. emplacement:
// that of its module, 'Slider1'. Gives { api, cles(), fermer() }: api, as jacdac of an extension;
// cles(), its modules in externes.
export function creerJacdacDirect({ externes, tour, nom, emplacement }) {
  const branchement = creerBranchementJacdac({ externes, groupeMs: 0 });
  const ouvert = branchement.ouvrir({
    envoyer: (message) => tour.jouer(harnais.recevoir, message),
    emplacement,
  });
  // A turn: what is refused stops the description, as an extension.
  const demander = (demande) => tour.jouer(() => ouvert.recevoir(branchement.verifier(demande)));

  // The changes of a turn, the last ones at the end (dernierALaFin): the only group of the harness.
  function grouper(action) {
    const changements = new Map();
    function partir() {
      const liste = [...changements.values()];
      changements.clear();
      demander({ action, changements: liste });
    }
    return {
      ajouter(cle, change) {
        changements.delete(cle);
        changements.set(cle, change);
        tour.noter(action, partir);
      },
    };
  }

  const harnais = globalThis.steamiBranchements.jacdac({
    dire(demande) {
      tour.vider();
      demander(demande);
    },
    grouper,
    depart: { services: SERVICES_KIT_A, limites: LIMITES_JACDAC },
    outils: { fonction },
    nom,
  });
  Object.freeze(harnais.api);

  return {
    api: harnais.api,
    cles: () => ouvert.modules.map(({ cle }) => cle),
    fermer: ouvert.fermer,
  };
}
