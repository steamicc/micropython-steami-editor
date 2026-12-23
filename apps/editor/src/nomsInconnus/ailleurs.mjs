// Whether a program shows that it also runs somewhere else than on the board: on a computer, or on
// another board. It may then name, in time or machine, what only the other one has, in a place that
// the board never reaches. Its text is enough: too many shapes to follow. Pure.
//
// tourneAussiAilleurs(texte) -> boolean. When in doubt, true: less is reported.

// What to do when a name, or a module, is not there.
const SANS_LE_NOM =
  /\bexcept\s*(:|[^:\n]*\b(ImportError|AttributeError|Exception|BaseException)\b)/;
// A list of errors on several lines.
const SANS_LE_NOM_LISTE =
  /\bexcept\s*\([^)]*\b(ImportError|AttributeError|Exception|BaseException)\b/;
// Which board, which system: sys.implementation, sys.platform, os.uname(), os.name, platform.
const OU = /\b(implementation|platform|uname|version_info)\b|\bos\s*\.\s*name\b/;

const sansCommentaires = (texte) => texte.replace(/#.*/g, '');

export function tourneAussiAilleurs(texte) {
  const code = sansCommentaires(texte);
  return [SANS_LE_NOM, SANS_LE_NOM_LISTE, OU].some((motif) => motif.test(code));
}
