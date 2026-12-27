// What a Python error means, for a beginner, in the words of the editor (erreurs in fr.mjs): see
// erreurs.mjs of @steamicc/board-connection.
// lancement: the last project run from here. Essayer gives main.py to the REPL and puts the other
// files in /ram, Envoyer puts them all in /flash.
import { TEXTES } from '../textes/fr.mjs';
import { creerExplicationsDuSimulateur } from './duSimulateur.mjs';

export const { expliquer, erreurExpliquee } = creerExplicationsDuSimulateur(TEXTES.erreurs);
