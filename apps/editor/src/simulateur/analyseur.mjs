// The logic analyser of the simulated board: it observes the two buttons that are on
// pins of the analyser, without the engine, as no program runs during a capture. The
// changes keep the time when they happened: a timer that comes late changes nothing.
import { ATTENTE_FRONT_S, PART_AVANT } from '../analyseur/script.mjs';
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
  // The capture that runs: { reglages, arme, debut, avant, limite, depart, changements, oublier }.
  // arme: when it was asked, with the levels depart; debut: the time 0, null while it waits for the
  // edge; avant: how many samples it keeps before.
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
    const { frequence, echantillons } = cours.reglages;
    cours.oublier();
    // As on the board: fewer when the edge comes early, none without a trigger.
    const depuis = Math.floor(((debut - cours.arme) * frequence) / 1000);
    const avant = Math.min(Math.round(echantillons * PART_AVANT), depuis);
    Object.assign(cours, { debut, avant });
    const duree = ((echantillons - avant) / frequence) * 1000;
    cours.oublier = minuteur(finir, duree - (horloge() - debut));
  }

  function finir() {
    const { reglages, debut, avant, depart, changements } = cours;
    const { broches, frequence, declenchement } = reglages;
    const echantillons = new Uint8Array(reglages.echantillons).fill(depart);
    for (const { temps, bits } of changements) {
      const i = avant + Math.ceil(((temps - debut) * frequence) / 1000);
      echantillons.fill(bits, Math.max(0, i));
    }
    const capture = { broches, frequence, echantillons, front: avant, declenchement };
    arreter({ capture, ancienne: false });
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
      const arme = horloge();
      const depart = niveaux(reglages.broches);
      cours = { reglages, arme, debut: null, limite: 0, depart, changements: [], oublier() {} };
      const { declenchement } = reglages;
      if (declenchement) {
        const attente = ATTENTE_FRONT_S * 1000;
        cours.limite = arme + attente;
        cours.oublier = minuteur(() => {
          const erreur = TEXTES.analyseurSimuleAucunFront(declenchement.broche, ATTENTE_FRONT_S);
          arreter({ erreur, ancienne: etat.capture !== null });
        }, attente);
      } else demarrer(arme);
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
      changements.push({ temps, bits: niveaux(reglages.broches) });
      if (debut !== null) return;
      const { broche, niveau: attendu } = reglages.declenchement;
      // A change: the pin was at the other level just before.
      if (BOUTON_DE[broche] === bouton && niveau(broche) === attendu && temps <= limite) {
        demarrer(temps);
      }
    },
  };
}
