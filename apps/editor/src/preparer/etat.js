// What the editor (App.jsx) needs from #preparer without loading the view itself.
import { useSyncExternalStore } from 'react';
import { estOccupee as pileOccupee } from '@steamicc/board-connection/pile-radio';
import { TEXTES } from '../textes/fr.mjs';
import { abonnerPreparation, course, parcours, preparationEnCours } from './course.mjs';

// For the editor (App.jsx): its board actions wait.
export const usePreparationEnCours = () =>
  useSyncExternalStore(abonnerPreparation, preparationEnCours, () => false);

// Leaving #preparer (App.jsx, on a change of the address): never during an
// installation; otherwise only once confirmed, the board left « inachevée ».
export function peutQuitterPreparer() {
  if (!course.etat.active) return true;
  if (course.etat.installation || pileOccupee(parcours.etat)) return false;
  return window.confirm(TEXTES.quitterPreparation);
}
