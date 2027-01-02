export function sortieErreur(texte, erreur) {
  if (!erreur) return texte;
  return `${texte}\u001b[0;1;31m${erreur}\u001b[0m`;
}

// The journal is a bounded snapshot. When its beginning is trimmed, the old
// tail is the new beginning and only the unseen tail must be appended.
export function differenceTerminal(ancien, nouveau) {
  if (nouveau.startsWith(ancien)) return nouveau.slice(ancien.length);
  if (ancien.startsWith(nouveau)) {
    const retire = ancien.slice(nouveau.length);
    if (/^[\x20-\x7e]*$/.test(retire)) return `\b`.repeat(retire.length) + '\u001b[K';
  }

  for (const taille of [256, 64, 16, 4]) {
    if (nouveau.length < taille || ancien.length < taille) continue;
    const ancre = nouveau.slice(0, taille);
    let debut = ancien.lastIndexOf(ancre);
    while (debut >= 0) {
      const reste = ancien.slice(debut);
      if (nouveau.startsWith(reste)) return nouveau.slice(reste.length);
      debut = ancien.lastIndexOf(ancre, debut - 1);
    }
  }

  return null;
}
