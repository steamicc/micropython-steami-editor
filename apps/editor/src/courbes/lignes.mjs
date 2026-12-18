// Reads one line printed by a program (MicroPython `print`) as numbers to plot.
// A line is either all named pairs (`temp: 21.5 accel.x: 0.1`) or all unnamed
// numbers (`21.5`, `1, 2`, `(1, 2)`, `[1, 2]`, `(7,)`); a mix is plain text.
export const LONGUEUR_MAX_LIGNE = 200;

// Python float literal, or what print gives for nan and infinities.
const NOMBRE = '[+-]?(?:(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?|nan|inf)';
// A name has no space or separator and never starts with a digit, + - or .
const NOM = '[^\\s:;,()\\[\\]"\'\\d+\\-.][^\\s:;,()\\[\\]"\']*';
const PAIRE = `${NOM}\\s*:\\s*${NOMBRE}`;
const LIGNE_NOMMEE = new RegExp(`^${PAIRE}(?:\\s+${PAIRE})*$`);
const UNE_PAIRE = new RegExp(`(${NOM})\\s*:\\s*(${NOMBRE})(?=\\s|$)`, 'g');
const SEUL = new RegExp(`^${NOMBRE}$`);

function enNombre(texte) {
  return texte.endsWith('nan') || texte.endsWith('inf') ? NaN : Number(texte);
}

function lireNommees(ligne) {
  const resultat = [];
  for (const [, nom, nombre] of ligne.matchAll(UNE_PAIRE)) {
    const point = nom.indexOf('.');
    const graphique = point < 0 ? nom : nom.slice(0, point);
    const serie = point < 0 ? nom : nom.slice(point + 1);
    if (serie === '') return null;
    resultat.push({ graphique, serie, valeur: enNombre(nombre) });
  }
  return resultat;
}

function lireSansNom(ligne) {
  let corps = ligne;
  let parentheses = false;
  if (/^\(.*\)$/.test(ligne)) {
    corps = ligne.slice(1, -1);
    parentheses = true;
  } else if (/^\[.*\]$/.test(ligne)) {
    corps = ligne.slice(1, -1);
  }
  const morceaux = corps.split(',').map((m) => m.trim());
  // A trailing comma is only allowed inside parentheses: `(7,)`.
  if (parentheses && morceaux.length > 1 && morceaux.at(-1) === '') morceaux.pop();
  if (!morceaux.every((m) => SEUL.test(m))) return null;
  return morceaux.map((m, i) => ({
    graphique: '',
    serie: String(i + 1),
    valeur: enNombre(m),
  }));
}

// Returns null for plain text, else [{ graphique, serie, valeur }] in order.
export function lireLigne(ligne) {
  if (ligne.length > LONGUEUR_MAX_LIGNE) return null;
  const texte = ligne.trim();
  if (texte === '') return null;
  return LIGNE_NOMMEE.test(texte) ? lireNommees(texte) : lireSansNom(texte);
}
