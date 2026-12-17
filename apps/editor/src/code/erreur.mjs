// Which line of the file shown to mark for an error { fichier, ligne, jeton }.
// `jeton` changes at every run: the cursor goes to the line once per token,
// even when the line is the same as last time.
// Returns { ligne, placer }: `ligne` is null when nothing is to be marked, and
// `placer` tells whether the cursor must be moved there now.
export function ligneAMarquer(erreur, nom, nbLignes, jetonPlace = null) {
  if (!erreur || erreur.fichier !== nom) return { ligne: null, placer: false };
  const { ligne, jeton } = erreur;
  if (!Number.isInteger(ligne) || ligne < 1 || ligne > nbLignes) {
    return { ligne: null, placer: false };
  }
  return { ligne, placer: jeton !== jetonPlace };
}
