// The number that a program gives to a function, read in its files: the 4 of
// radio.set_group(4). It is all that an extension knows of the program (programme.suivreAppel()
// in harnais.js), never its text.
import { lireProjet } from '../lecture.mjs';

// fichiers: [{ nom, contenu }]; fonction: the name of a method ('set_group') or of a function.
// Gives the first argument of its first call, an integer written there or in a constant;
// undefined without a call; null when only the run can tell.
export function argumentDe(fichiers, fonction) {
  const lus = lireProjet(fichiers);
  for (const lu of lus) {
    const appel = lu.appels.find(({ nom }) => nom === fonction);
    if (!appel) continue;
    const { argument } = appel;
    if (!argument) return null;
    if (argument.nom === undefined) return argument.nombre;
    // The file itself first: a constant may come from another one.
    const valeurs = [lu, ...lus].map((l) => l.constantes.get(argument.nom)).find(Boolean);
    const [n, ...autres] = new Set(valeurs ?? []);
    return n !== undefined && autres.length === 0 ? n : null;
  }
  return undefined;
}
