// Who holds the buttons of the simulated board: fingers, the mouse, the keyboard. A
// button is released when nobody holds it any more. appuyer(nom), relacher(nom): those of
// the controller (simulateur.mjs).
export function creerAppuis({ appuyer, relacher }) {
  const tenus = new Map(); // name -> Set of sources
  return {
    // source: the id of a pointer, or any name.
    appuyer(nom, source) {
      const sources = tenus.get(nom) ?? new Set();
      sources.add(source);
      if (tenus.has(nom)) return;
      tenus.set(nom, sources);
      appuyer(nom);
    },
    relacher(nom, source) {
      const sources = tenus.get(nom);
      if (!sources?.delete(source) || sources.size > 0) return;
      tenus.delete(nom);
      relacher(nom);
    },
    // Whoever holds it: the button goes away, and hears none of them any more.
    lacher(nom) {
      if (tenus.delete(nom)) relacher(nom);
    },
    toutRelacher() {
      const noms = [...tenus.keys()];
      tenus.clear();
      for (const nom of noms) relacher(nom);
    },
    tient: (nom) => tenus.has(nom),
  };
}
