// The blocks typed in the console, line by line.

// A line that MicroPython goes on with (mp_repl_continue_with_input).
const MOT_DE_BLOC = /^\s*(?:if|while|for|try|with|def|class|async)\b/;
const CHAINES = /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g;
// Strings and comment left out.
const finitParDeuxPoints = (ligne) => /:\s*$/.test(ligne.replace(CHAINES, '').replace(/#.*$/, ''));

export const ouvreUnBloc = (ligne) => MOT_DE_BLOC.test(ligne);

// Nothing after its ":", so the rest of the block has to come.
export const commenceUnBloc = (ligne) => ouvreUnBloc(ligne) && finitParDeuxPoints(ligne);

// The indentation of the line after this one, as readline_auto_indent.
export function indentationApres(ligne) {
  if (ligne.trim() === '') return '';
  return /^ */.exec(ligne)[0] + (finitParDeuxPoints(ligne) ? '    ' : '');
}

// How many spaces Backspace takes away when only spaces are before the cursor, as a
// code editor does: back to the level before. 0: it does as usual.
export function reculDeNiveau(avant) {
  const espaces = /(?:^|\n)( *)$/.exec(avant)?.[1].length ?? 0;
  return espaces && (espaces % 4 || 4);
}
