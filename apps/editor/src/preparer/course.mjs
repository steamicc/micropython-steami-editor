// The preparation of a board (Preparer.jsx) and the radio stack parcours, one of
// each for the page. Apart from the view, for the editor must know that they hold
// the board (useCarte.js), and the view uses the link of the editor.
import { creerParcoursPile, estOccupee } from '@steamicc/board-connection/pile-radio';

// One radio stack parcours for the page (the package exports none).
export const parcours = creerParcoursPile();

// The preparation that runs, at the module level: it outlives the view.
// etat: { active, installation }; abandon: the view was left, the run stops at
// its next step; repondre: answers the question it waits for.
export const course = (() => {
  let etat = Object.freeze({ active: false, installation: false });
  const abonnes = new Set();
  return {
    abandon: false,
    repondre: null,
    get etat() {
      return etat;
    },
    changer(partie) {
      if (Object.keys(partie).every((cle) => etat[cle] === partie[cle])) return;
      etat = Object.freeze({ ...etat, ...partie });
      for (const fn of [...abonnes]) fn();
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
  };
})();

// For the editor: a board is being prepared, or the radio stack parcours holds it;
// its board actions wait.
export const preparationEnCours = () => course.etat.active || estOccupee(parcours.etat);
export function abonnerPreparation(fn) {
  const a = course.abonner(fn);
  const b = parcours.abonner(fn);
  return () => {
    a();
    b();
  };
}

// Leaving #preparer (App.jsx, on a change of the address): never during an
// installation; otherwise only once confirmed, the board left « inachevée ».
export function peutQuitterPreparer(confirmation) {
  if (!course.etat.active) return true;
  if (course.etat.installation || estOccupee(parcours.etat)) return false;
  return window.confirm(confirmation);
}
