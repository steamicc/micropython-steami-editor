// The sentences about the board, written by the editor from what the package says: a code and its
// data (« dit », see the README of @steamicc/board-connection). Pure.
import { TEXTES } from '../textes/fr.mjs';

// Our apostrophes, between two letters only: a quoted name keeps its quotes.
const apostrophes = (texte) => texte?.replace(/(?<=\p{L})'(?=\p{L})/gu, '’') ?? null;

// dit: what is said, or null for a sentence that the editor wrote. texte: the sentence that
//   came with it, shown when we have none for this code (a newer package).
// tache: another action than Essayer, which is not the button to use again. choisirCarte:
//   « Essayer » is for the simulator, chosen by the student after the board was lost (cible.mjs):
//   « Carte » must be chosen again.
export function phraseDe(dit, texte, { tache = null, choisirCarte = false } = {}) {
  if (!dit || !Object.hasOwn(TEXTES.carteDits, dit.code)) return apostrophes(texte);
  return TEXTES.carteDits[dit.code](dit.donnees ?? {}, { tache, choisirCarte });
}
