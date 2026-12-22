// What a checker finds in a program, in our words. A finding: { sorte, de, a, nom }.
// de, a: positions in the text, those of a string of JavaScript. For a name, exactly its place.
// For a margin, on its line; for a word out of its place, on the word. For the others, only where
// the checker stopped, at the sign or on the line below: traduire.mjs looks for the place to show.
// nom: the unknown name, for DE_NOMS only.
//
// 'autre' is any mistake of writing that has no better kind: MicroPython gives its line then. What
// is neither a mistake of writing nor an unknown name (types, style, ...) is not a finding.
export const DE_NOMS = [
  'nom',
  'membre', // read after a dot. Not led.compteur = 3: the object takes a new name
  'import', // from steami import nom. Not a module that is not found
];
export const D_ECRITURE = [
  'signeOuvert', // ( [ or { never closed
  'deuxPoints', // : expected
  'texteSansFin',
  'finDeLigne', // the statement should end there
  'expression', // a value expected; on the word, for an else that is alone
  'bloc', // a line with a larger margin expected
  'decalageEnTrop', // a margin
  'decalageSansBloc', // a margin that is the one of no block above
  'tabulations', // mixed with spaces; MicroPython may accept them
  'trySeul', // without except nor finally
  'horsFonction', // a word: return, yield, await
  'horsBoucle', // a word: break, continue
  'autre',
];
