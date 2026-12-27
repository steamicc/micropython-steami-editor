// What the text of a program tells about one of its lines.

// What ends the program without an error; not the method of an object, as c.reset().
const SORTIE = /\bSystemExit\b|(^|[^.\w])((sys|machine)\.)?(exit|reset|deepsleep)\s*\(/;
export const sortDuProgramme = (ligne) => SORTIE.test(ligne);

const retrait = (ligne) => ligne.length - ligne.trimStart().length;

// Whether a line is inside a function, from the indentation of the lines around it. numero: of
// the line, from 1.
export function dansFonction(source, numero) {
  const lignes = source.split('\n');
  let sous = retrait(lignes[numero - 1] ?? '');
  for (let i = numero - 2; i >= 0 && sous > 0; i--) {
    const texte = lignes[i].trim();
    if (!texte || texte.startsWith('#') || retrait(lignes[i]) >= sous) continue;
    if (/^(async\s+)?def\b/.test(texte)) return true;
    sous = retrait(lignes[i]);
  }
  return false;
}
