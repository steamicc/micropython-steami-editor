// A text replaced as a whole by the one of the other tab: where a mistake of
// verification/diagnostic.mjs is in the new one. Pure; ancien, nouveau: the texts as CodeMirror
// holds them.
//
// Its line is as far from the start, or from the end, as it was, when all that is on that side
// is the same. null: its line has changed, or there are changes on both sides.
export function deplacer(faute, ancien, nouveau) {
  const { from, to, text } = ancien.lineAt(faute.de);
  const avant = ancien.toString();
  const apres = nouveau.toString();
  const placer = (decalage, lignes) => {
    const ligne = nouveau.lineAt(from + decalage);
    if (ligne.from !== from + decalage || ligne.text !== text) return null;
    return {
      ...faute,
      de: faute.de + decalage,
      a: faute.a + decalage,
      ligne: ligne.number,
      ligneMoteur: faute.ligneMoteur && Math.max(1, faute.ligneMoteur + lignes),
    };
  };
  const memeDebut = apres.startsWith(avant.slice(0, to)) ? placer(0, 0) : null;
  if (memeDebut || !apres.endsWith(avant.slice(from))) return memeDebut;
  return placer(nouveau.length - ancien.length, nouveau.lines - ancien.lines);
}
