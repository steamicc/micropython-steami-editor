// The text of a console, fed by the output of a program. Without import: the demo of the wiki
// (demo/) has a simulated board only.

// The two below are those of @steamicc/board-connection/deroulement, which a page without a board
// would load whole for them (journal.test.mjs compares them).
export const LIMITE_SORTIE = 100_000; // characters
export const texteConsole = (texte) => texte.replace(/\r\n?/g, '\n');

// As many lines as TamponLignes of that package. Its class is not used here: it only gives
// complete lines, and an output without a line end must show too.
export const LIMITE_LIGNES = 2000;

// Keeps the end of a long output, from the start of a line when possible. The
// lines count as much as the characters: the browser lays out every line again
// at each frame, and `while True: print(1)` gives tens of thousands of them.
function borner(texte, limite, limiteLignes) {
  let debut = 0;
  if (texte.length > limite) {
    debut = texte.length - limite;
    const ligne = texte.indexOf('\n', debut);
    if (ligne >= 0 && ligne < texte.length - 1) debut = ligne + 1;
  }
  // The line end of the last line does not start another one.
  let position = texte.length - 1;
  for (let n = 0; n < limiteLignes; n++) {
    if (position <= debut) return texte.slice(debut);
    position = texte.lastIndexOf('\n', position - 1);
    if (position < debut) return texte.slice(debut);
  }
  return texte.slice(position + 1);
}

const parImage = (fn) =>
  (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(fn);

// planifier: groups the updates, one per frame, for a program that prints a lot.
export function creerJournal({
  planifier = parImage,
  limite = LIMITE_SORTIE,
  limiteLignes = LIMITE_LIGNES,
} = {}) {
  let recu = '';
  let texte = '';
  let planifie = false;
  let generation = 0;
  const abonnes = new Set();

  function publier() {
    const suivant = texteConsole(recu);
    if (suivant === texte) return;
    texte = suivant;
    for (const fn of [...abonnes]) fn();
  }

  return {
    get texte() {
      return texte;
    },
    // Changes each time the journal is emptied.
    get generation() {
      return generation;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    ajouter(morceau) {
      recu = borner(recu + morceau, limite, limiteLignes);
      if (planifie) return;
      planifie = true;
      planifier(() => {
        planifie = false;
        publier();
      });
    },
    // Is the next text at the start of a line?
    get finDeLigne() {
      return recu === '' || recu.endsWith('\n');
    },
    // Takes back the end of the output, when it turns out not to be one.
    retirerFin(fin) {
      if (!recu.endsWith(fin)) return;
      recu = recu.slice(0, recu.length - fin.length);
      publier();
    },
    // Takes back the last characters, whatever they are.
    effacer(n) {
      recu = recu.slice(0, Math.max(0, recu.length - n));
      publier();
    },
    vider() {
      recu = '';
      generation += 1;
      publier();
    },
  };
}
