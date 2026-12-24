// The logic analyser of the simulated board: it observes the two buttons that are on
// pins of the analyser, without the engine, as no program runs during a capture. The
// changes keep the time when they happened: a timer that comes late changes nothing.
import { ATTENTE_FRONT_S } from '../analyseur/script.mjs';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { horlogeCommune } from './memoire.mjs';

// The pin of each button: 1 at rest, 0 while it is pressed.
export const BOUTON_DE = Object.freeze({ P5: 'A', P11: 'B' });
export const BROCHES_SIMULEES = Object.freeze(Object.keys(BOUTON_DE));

const minuteurParDefaut = (fn, ms) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

// horloge: in ms. minuteur(fn, ms): calls fn later, gives what cancels it.
// surChangement(): called each time etat changes.
export function creerAnalyseur({
  horloge = horlogeCommune,
  minuteur = minuteurParDefaut,
  surChangement = () => {},
} = {}) {
  let etat = Object.freeze({ capture: null, enCours: false, ancienne: false, erreur: null });
  const tenus = new Set();
  // The capture that runs: { reglages, debut, limite, depart, changements, oublier }.
  // debut: null while it waits for the edge.
  let cours = null;

  function changerEtat(suite) {
    etat = Object.freeze({ ...etat, ...suite });
    surChangement();
  }

  const niveau = (broche) => (tenus.has(BOUTON_DE[broche]) ? 0 : 1);
  const niveaux = (broches) => broches.reduce((bits, broche, k) => bits | (niveau(broche) << k), 0);

  function arreter(suite) {
    cours.oublier();
    cours = null;
    changerEtat({ enCours: false, ...suite });
  }

  function demarrer(debut) {
    const { broches, frequence, echantillons } = cours.reglages;
    cours.oublier();
    Object.assign(cours, { debut, depart: niveaux(broches), changements: [] });
    cours.oublier = minuteur(finir, (echantillons / frequence) * 1000 - (horloge() - debut));
  }

  function finir() {
    const { reglages, debut, depart, changements } = cours;
    const { broches, frequence, declenchement } = reglages;
    const echantillons = new Uint8Array(reglages.echantillons).fill(depart);
    for (const { temps, bits } of changements) {
      echantillons.fill(bits, Math.ceil(((temps - debut) * frequence) / 1000));
    }
    arreter({ capture: { broches, frequence, echantillons, declenchement }, ancienne: false });
  }

  return {
    // { capture, enCours, ancienne, erreur }, as the one of the board (useCarte.js).
    // erreur: the text of the last capture when it failed, or null.
    get etat() {
      return etat;
    },
    // reglages: { broches, frequence, echantillons, declenchement }, the pins among
    // BROCHES_SIMULEES. Nothing happens while a capture runs.
    capturer(reglages) {
      if (cours) return;
      cours = { reglages, debut: null, limite: 0, oublier() {} };
      const { declenchement } = reglages;
      if (declenchement) {
        const attente = ATTENTE_FRONT_S * 1000;
        cours.limite = horloge() + attente;
        cours.oublier = minuteur(() => {
          const erreur = TEXTES.analyseurSimuleAucunFront(declenchement.broche, ATTENTE_FRONT_S);
          arreter({ erreur, ancienne: etat.capture !== null });
        }, attente);
      } else demarrer(horloge());
      changerEtat({ enCours: true, erreur: null });
    },
    annuler() {
      if (cours) arreter({ ancienne: etat.capture !== null });
    },
    // A button was pressed or released.
    changer(bouton, appuye) {
      if (tenus.has(bouton) === appuye) return;
      if (appuye) tenus.add(bouton);
      else tenus.delete(bouton);
      if (!cours) return;
      const temps = horloge();
      const { reglages, debut, limite, changements } = cours;
      if (debut !== null) {
        changements.push({ temps, bits: niveaux(reglages.broches) });
        return;
      }
      const { broche, niveau: attendu } = reglages.declenchement;
      // A change: the pin was at the other level just before.
      if (BOUTON_DE[broche] === bouton && niveau(broche) === attendu && temps <= limite) {
        demarrer(temps);
      }
    },
  };
}
