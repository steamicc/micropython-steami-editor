// What a checker finds in a program, in our words. A finding: { sorte, de, a, nom }.
// de, a: positions in the text. For a name, exactly its place. For a mistake of writing, only
// where the checker stopped, at the sign or on the line below: traduire.mjs looks for the place
// to show. nom: the unknown name, for DE_NOMS only.
//
// 'autre' is any mistake of writing that has no better kind: MicroPython gives its line then. What
// is neither a mistake of writing nor an unknown name (types, style, ...) is not a finding.
export const DE_NOMS = ['nom', 'membre', 'import'];
export const D_ECRITURE = [
  'signeOuvert', // ( [ or { never closed
  'deuxPoints', // : expected
  'texteSansFin',
  'finDeLigne', // the statement should end there
  'expression', // a value expected
  'bloc', // a line with a larger margin expected
  'decalageEnTrop',
  'decalageSansBloc', // a margin that is the one of no block above
  'tabulations', // mixed with spaces; MicroPython may accept them
  'trySeul', // without except nor finally
  'horsFonction', // return, yield, await
  'horsBoucle', // break, continue
  'autre',
];
