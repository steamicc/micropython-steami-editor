// L'éditeur de blocs choisi par le lecteur, commun aux programmes et aux textes de toutes les pages.
import { useSyncExternalStore } from 'react';
import { creerChoix } from './makecode.mjs';

export const choix = creerChoix();

/** L'éditeur choisi : 'vittascience' (aussi au rendu serveur) ou 'makecode'. */
export function useEditeur() {
  return useSyncExternalStore(
    choix.abonner,
    () => choix.editeur,
    () => 'vittascience',
  );
}
