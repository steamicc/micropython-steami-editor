// The sentences about the board, written by the editor from what the package says: a code and its
// data (« dit », see the README of @steamicc/board-connection). Pure.
import { affichageProgression } from '@steamicc/board-connection/carte-logique';
import {
  ditDeLaCarte,
  ditDeSession,
  erreurCarteAffichee,
  messageSession,
} from '@steamicc/board-connection/deroulement';
import { dire } from '@steamicc/board-connection/dits';
import { TEXTES } from '../textes/fr.mjs';
import { ID_EDITEUR } from './situation.mjs';

// Our apostrophes, between two letters only: a quoted name keeps its quotes.
export const apostrophes = (texte) => texte?.replace(/(?<=\p{L})'(?=\p{L})/gu, '’') ?? null;

// dit: what is said, or null for a sentence that the editor wrote, which stays as it is. texte: the
//   sentence that came with it, shown when we have none for this code, or for one of its keys (a
//   newer package).
// tache: another action than Essayer, which is not the button to use again. choisirCarte:
//   « Essayer » is for the simulator, chosen by the student after the board was lost (cible.mjs):
//   « Carte » must be chosen again. bouton: the button to use again on another screen, where no
//   program is run.
export function phraseDe(dit, texte, { tache = null, choisirCarte = false, bouton = null } = {}) {
  if (!dit) return texte ?? null;
  if (!Object.hasOwn(TEXTES.carteDits, dit.code)) return apostrophes(texte);
  try {
    return TEXTES.carteDits[dit.code](dit.donnees ?? {}, { tache, choisirCarte, bouton });
  } catch {
    return apostrophes(texte);
  }
}

// The error of the connection for another screen than the editor, or null. bouton: see phraseDe().
export const phraseDeConnexion = ({ erreur, erreurDite }, { bouton }) =>
  phraseDe(erreurDite, erreur, { bouton });

// What is shown of the board: { message, erreur, erreurCarte, progression: { valeur, texte } }.
// erreurCarte: the error of the connection, when the action has none of its own.
export function phrasesDeLaCarte({ etatCarte, etatSession, choisirCarte }) {
  const { tache } = etatSession;
  const phrase = (dit, texte) => phraseDe(dit, texte, { tache, choisirCarte });
  // Unplugging a board that has its program is not an error.
  const partie = etatSession.message === TEXTES.envoiDeconnecte;
  const erreurCarte = partie ? null : erreurCarteAffichee(etatCarte, etatSession, ID_EDITEUR);
  const { valeur, texte } = affichageProgression(etatCarte.progression);
  return {
    message: phrase(ditDeSession(etatSession), messageSession(etatSession)),
    erreur: phrase(etatSession.erreurDite, etatSession.erreur),
    erreurCarte:
      erreurCarte && phrase(ditDeLaCarte(etatCarte, etatSession, ID_EDITEUR), erreurCarte),
    progression: {
      valeur,
      texte: valeur === null ? phrase(dire('preparation-carte'), texte) : texte,
    },
  };
}
