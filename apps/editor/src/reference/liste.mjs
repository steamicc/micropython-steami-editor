// The order of the list of the completion, and the list as CodeMirror shows it. Pure.
//
// RANGS: what comes above what. It is the `boost` of an option: CodeMirror adds it to what it
//   gives to the letters typed, and follows sortText when two options are equal.
// listeMontree(resultat, etat) -> { from, options } | null: what is on the screen for a
//   result of completer() (completion.mjs), in this order; null when nothing is. For the tests and for
//   scripts/frappe.mjs. CodeMirror does it by itself in the page:
//   e2e/completion.spec.mjs checks that both say the same.

// From the last to the first.
export const RANGS = {
  // A name that comes with its import, below all that the program has: of the cards, of the
  // other modules, then the modules themselves.
  A_IMPORTER: [-1, -2, -3],
  // The functions of Python and its values. Also what is alone in its list: methods, modules.
  ORDINAIRE: 0,
  MOT_PYTHON: 1,
  NOM_DU_PROGRAMME: 2,
  // After except and raise.
  EXCEPTION: 3,
  PARAMETRE: 4,
  // Where a number is expected: the variables that hold one, below the name of a parameter that
  // may be left out, which says what the number is for.
  VARIABLE_NOMBRE: 5,
  PARAMETRE_AVANT_NOMBRE: 6,
  // Above what CodeMirror takes off for the case of a letter (CASSE): color=re gives RED
  // before result.
  VALEUR_ATTENDUE: 500,
  // A name typed whole stays first, also above the values: Enter keeps it.
  MOT_ENTIER: 1000,
};

// What CodeMirror takes off (filterStrict).
const CASSE = 200;
const INCOMPLET = 100;

export function listeMontree(resultat, etat) {
  if (!resultat) return null;
  const { from } = resultat;
  const mot = etat.sliceDoc(from, etat.selection.main.head);
  const note = ({ label, boost = 0 }) =>
    boost - (label.startsWith(mot) ? 0 : CASSE) - (label.length === mot.length ? 0 : INCOMPLET);
  const cle = ({ label, sortText }) => sortText || label;
  const options = resultat.options
    .filter(({ label }) => label.toLowerCase().startsWith(mot.toLowerCase()))
    .sort((a, b) => note(b) - note(a) || cle(a).localeCompare(cle(b)))
    // The same twice in a row is shown once.
    .filter((o, i, l) => o.label !== l[i - 1]?.label || o.boost !== l[i - 1].boost);
  return options.length > 0 ? { from, options } : null;
}
