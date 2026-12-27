// Les blocs Python tapés à la console « >>> », ligne par ligne.

// Une ligne que MicroPython fait continuer (mp_repl_continue_with_input).
const MOT_DE_BLOC = /^\s*(?:if|while|for|try|with|def|class|async)\b/;
const CHAINES = /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g;
// Sans les textes ni le commentaire.
const finitParDeuxPoints = (ligne) => /:\s*$/.test(ligne.replace(CHAINES, '').replace(/#.*$/, ''));

export const ouvreUnBloc = (ligne) => MOT_DE_BLOC.test(ligne);

// Rien après ses deux-points : la suite du bloc doit venir.
export const commenceUnBloc = (ligne) => ouvreUnBloc(ligne) && finitParDeuxPoints(ligne);

// Le décalage de la ligne qui suit celle-ci, comme readline_auto_indent.
export function indentationApres(ligne) {
  if (ligne.trim() === '') return '';
  return /^ */.exec(ligne)[0] + (finitParDeuxPoints(ligne) ? '    ' : '');
}

// Combien d'espaces Retour arrière efface quand il n'y a que des espaces avant le curseur, comme
// un éditeur de code : retour au niveau d'avant. 0 : il fait comme d'habitude.
export function reculDeNiveau(avant) {
  const espaces = /(?:^|\n)( *)$/.exec(avant)?.[1].length ?? 0;
  return espaces && (espaces % 4 || 4);
}
