// The turn of a description of kit A: what it changes while one of its functions runs leaves when
// that function ends, as for an extension, but at once, in the call. Its first error stops it: what
// it had asked for before leaves, then nothing is played nor sent any more.
//
// surErreur(e): once, by this error.
export function creerTour(surErreur) {
  const attente = new Map(); // key -> what makes it leave, in the order they were noted
  let profondeur = 0;
  let echec = false;
  let fini = false; // once all that came before the error has left

  // One that is noted meanwhile leaves too.
  function vider() {
    for (const [cle, partir] of attente) {
      attente.delete(cle);
      partir();
    }
  }

  function echouer(e) {
    if (echec) return; // the first one is the one to say
    echec = true;
    vider();
    fini = true;
    surErreur(e);
  }

  // fn(...args) in this turn, or in one of its own, and what it gives: undefined once stopped.
  function jouer(fn, ...args) {
    if (fini) return undefined;
    profondeur += 1;
    try {
      const rendu = fn(...args);
      if (profondeur === 1) vider();
      return rendu;
    } catch (e) {
      echouer(e);
      return undefined;
    } finally {
      profondeur -= 1;
    }
  }

  return {
    jouer,
    // partir(): called once at the end of the turn, whatever the number of changes under this key;
    // at once out of a turn, for a timer of the description.
    noter(cle, partir) {
      if (fini) return;
      if (!attente.has(cle)) attente.set(cle, partir);
      if (profondeur === 0) jouer(() => {});
    },
    // Before what must come after the changes: an event of the module.
    vider,
  };
}
