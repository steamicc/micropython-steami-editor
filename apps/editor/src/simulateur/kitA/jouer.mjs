// Plays a description of kit A in the page: written as an extension, without its room, since its
// code is that of the editor. All is done when a call returns: the module is there for the program
// that starts just after.
//
// Nothing stops a description that never ends: kitA.essai.mjs plays each one in a worker.
import { creerJacdacDirect } from './jacdacDirect.mjs';
import { creerPanneauDirect } from './panneauDirect.mjs';
import { creerTour } from './tour.mjs';

// description: the export of a file of this folder. externes: creerModulesExternes(). emplacement:
// the place of its module, 'Slider1'. surChangement(): its panel, or arret, changed.
export function jouer(description, { externes, emplacement = null, surChangement = () => {} }) {
  let arret = null;
  // An error of ours: its module keeps its last values, and says it to nobody else.
  const tour = creerTour((e) => {
    console.error(e);
    const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    arret = Object.freeze({ cause: 'erreur', detail, ligne: null });
    surChangement();
  });
  const { nom } = description;
  const jacdac = creerJacdacDirect({ externes, tour, nom, emplacement });
  const { api: panneau, vue } = creerPanneauDirect({ tour, surChangement });
  // For the timers of a description: garder(fn) is fn, whose error stops the description as one of
  // its other functions. A room does it by itself, and does not give it.
  const garder = (fn) => () => tour.jouer(fn);
  tour.jouer(() => {
    description.demarrer(Object.freeze({ jacdac: jacdac.api, panneau, garder }));
  });

  // As a device (extensions/appareil.mjs).
  return {
    get controles() {
      return vue.controles;
    },
    get arret() {
      return arret;
    },
    get modules() {
      const siennes = jacdac.cles();
      return externes.liste.filter(({ cle }) => siennes.includes(cle));
    },
    erreur: vue.erreur,
    refus: (id, valeur) => (arret ? 'arret' : vue.refus(id, valeur)),
    agir: (id, valeur) => (arret ? 'arret' : vue.agir(id, valeur)),
    // By the pupil, or by the page for a program that does not name it.
    brancherModule(cle, oui) {
      if (jacdac.cles().includes(cle)) externes.brancher(cle, oui);
    },
    // A new program: its first values, then those of its cursors. options: see repartir() of
    // modulesExternes.mjs.
    repartir: (options) => jacdac.cles().forEach((cle) => externes.repartir(cle, options)),
    fermer: jacdac.fermer,
  };
}
