// What the console shows. It lives above the layout, like the session of the
// board: hiding the console unmounts it, and its text must stay. Kept apart
// from the output of the session, which cannot be cleared while a program runs.
import { LIMITE_SORTIE, texteConsole } from '@steamicc/board-connection/deroulement';

// As many lines as TamponLignes of the package. That class is not used here: it
// only gives complete lines, and an output without a line end must show too.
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
    vider() {
      recu = '';
      generation += 1;
      publier();
    },
  };
}

// The session of the package, whose output also goes to the journal: emptied
// when a run starts, then fed by that run only. Everything else (state, REPL,
// questions) is the session itself.
export function sessionAvecJournal(session, journal) {
  return Object.create(session, {
    commencer: {
      value(id) {
        journal.vider();
        const jeton = session.commencer(id);
        session.retenir({ installationCoupee: false, programmeParti: false });
        return jeton;
      },
    },
    ajouterSortie: {
      value(jeton, texte) {
        if (jeton === session.jeton) journal.ajouter(texte);
        session.ajouterSortie(jeton, texte);
      },
    },
  });
}
