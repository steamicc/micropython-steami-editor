import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';

// The exchanges that a step by step shows: { titre, plusieurs: whether each one has to say its
// line }. precedente: the line that has just run, that of the title without any exchange. A few
// have no known line, those of the end of a with for example.
export function titreDesEchanges(echanges, precedente) {
  const lignes = new Set(echanges.map((e) => e.pendant?.ligne));
  if (lignes.size === 0) lignes.add(precedente);
  const inconnue = lignes.has(undefined);
  return {
    titre: inconnue ? T.echangesDepuis : T.echangesLignes([...lignes].sort((a, b) => a - b)),
    plusieurs: lignes.size > 1,
  };
}
