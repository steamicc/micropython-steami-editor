// Whether a line of a program is inside a function, from the indentation of the lines around it.

const retrait = (ligne) => ligne.length - ligne.trimStart().length;

// numero: of the line, from 1.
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
