// The unknown names of the code, between the help (reference/aide.mjs), which has the API of the
// board, and the check of the program (verification/extension.mjs), which shows them. They load
// apart, in any order.
import { Facet } from '@codemirror/state';

// (state, the mistake shown or null) -> the unknown name to show, as a mistake, or null;
// undefined: the program is not read to its end yet, ask again.
export const chercheNom = Facet.define({ combine: ([chercher = null]) => chercher });
