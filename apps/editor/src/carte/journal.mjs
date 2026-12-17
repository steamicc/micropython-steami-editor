// What the console shows. It lives above the layout, like the session of the
// board: hiding the console unmounts it, and its text must stay. Kept apart
// from the output of the session, which cannot be cleared while a program runs.
import { LIMITE_SORTIE, texteConsole } from '@steamicc/board-connection/deroulement';

// Keeps the end of a long output, from the start of a line when possible.
function borner(texte, limite) {
  if (texte.length <= limite) return texte;
  const fin = texte.slice(-limite);
  const ligne = fin.indexOf('\n');
  return ligne >= 0 && ligne < fin.length - 1 ? fin.slice(ligne + 1) : fin;
}

const parImage = (fn) =>
  (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(fn);

// planifier: groups the updates, one per frame, for a program that prints a lot.
export function creerJournal({ planifier = parImage, limite = LIMITE_SORTIE } = {}) {
  let recu = '';
  let texte = '';
  let planifie = false;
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
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    ajouter(morceau) {
      recu = borner(recu + morceau, limite);
      if (planifie) return;
      planifie = true;
      planifier(() => {
        planifie = false;
        publier();
      });
    },
    vider() {
      recu = '';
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
        return session.commencer(id);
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
