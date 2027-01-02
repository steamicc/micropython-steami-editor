// Tiny external store for the active cursor line in main.py. Keeping it out of
// VueEditeur's React state avoids re-rendering the whole application whenever
// the student moves the cursor; only AnalyseurDe subscribes to it.
export function creerLigneCurseur(initial = 1) {
  let ligne = initial;
  const abonnes = new Set();
  return {
    lire: () => ligne,
    definir(nouvelle) {
      if (nouvelle === ligne) return;
      ligne = nouvelle;
      for (const fn of [...abonnes]) fn();
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
  };
}
