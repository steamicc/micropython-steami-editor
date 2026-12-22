// What the check of the program (verification/extension.mjs) asks of the rest of the editor.
// They load apart, in any order.
import { Facet } from '@codemirror/state';

const dernier = { combine: ([valeur = null]) => valeur };

// { nom, fichiers }: the file shown, and those of its project, [{ nom, contenu }].
export const projetOuvert = Facet.define(dernier);

// The help (reference/aide.mjs), which has the API of the board: (state, { nom, de }) ->
// { aide, proposition }, what to write instead of an unknown name (reference/aideDuNom.mjs).
export const aideNom = Facet.define(dernier);
