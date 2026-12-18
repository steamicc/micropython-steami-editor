// Reads one line printed by a program (MicroPython `print`) as numbers to plot.
// A line is either all named pairs (`temp: 21.5 accel.x: 0.1`) or all unnamed
// numbers (`21.5`, `1, 2`, `(1, 2)`, `[1, 2]`, `(7,)`); a mix is plain text.
export const LONGUEUR_MAX_LIGNE = 200;

// Python float literal, or what print gives for nan and infinities. Each
// pattern here must match a given text in one way only: `\d+\.?\d*` could split
// `65535` in many ways, and a long line that failed at its end then took
// seconds to reject (the splits multiply across pairs).
const NOMBRE = '[+-]?(?:(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?|nan|inf)';
// A name has no space or separator and never starts with a digit, + - or .
const NOM = '[^\\s:;,()\\[\\]"\'\\d+\\-.][^\\s:;,()\\[\\]"\']*';
const PAIRE = `${NOM}\\s*:\\s*${NOMBRE}`;
// Pairs are separated by spaces or commas (`x:1 y:2`, `x: 1, y: 2`).
const SEPARATEUR = '(?:\\s*,\\s*|\\s+)';
const LIGNE_NOMMEE = new RegExp(`^${PAIRE}(?:${SEPARATEUR}${PAIRE})*$`);
const UNE_PAIRE = new RegExp(`(${NOM})\\s*:\\s*(${NOMBRE})(?=[\\s,]|$)`, 'g');
const SEUL = new RegExp(`^${NOMBRE}$`);

function enNombre(texte) {
  return texte.endsWith('nan') || texte.endsWith('inf') ? NaN : Number(texte);
}

function lireNommees(ligne) {
  const resultat = [];
  for (const [, nom, nombre] of ligne.matchAll(UNE_PAIRE)) {
    const courbe = decouperNom(nom);
    if (courbe === null) return null;
    resultat.push({ ...courbe, valeur: enNombre(nombre) });
  }
  return resultat;
}

// `accel.x` is curve `x` of graph `accel`; null when a part is empty.
function decouperNom(nom) {
  const point = nom.indexOf('.');
  const graphique = point < 0 ? nom : nom.slice(0, point).trim();
  const serie = point < 0 ? nom : nom.slice(point + 1).trim();
  return serie === '' ? null : { graphique, serie };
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
  // Outside brackets (MakeCode style) it needs two values before it: `1, 2,`.
  const virgule = parentheses ? morceaux.length > 1 : morceaux.length > 2;
  if (virgule && morceaux.at(-1) === '') morceaux.pop();
  if (!morceaux.every((m) => SEUL.test(m))) return null;
  return morceaux.map((m, i) => ({
    graphique: '',
    serie: String(i + 1),
    valeur: enNombre(m),
  }));
}

// Vittascience graph blocks print `@Graph:temp:21.5|hum:40|`: pieces split on
// `|`, each `name:value` (cut at the last colon) or a bare value. Invalid
// pieces are skipped; unnamed values are ranked 1, 2... in graph ''.
function lireGraph(reste) {
  const resultat = [];
  let rang = 0;
  for (const brut of reste.split('|')) {
    const morceau = brut.trim();
    if (morceau === '') continue;
    const deux = morceau.lastIndexOf(':');
    const nom = deux < 0 ? '' : morceau.slice(0, deux).trim();
    const texte = deux < 0 ? morceau : morceau.slice(deux + 1).trim();
    let valeur;
    if (SEUL.test(texte)) valeur = enNombre(texte);
    else if (/^(?:True|true)$/.test(texte)) valeur = 1;
    else if (/^(?:False|false)$/.test(texte)) valeur = 0;
    else continue;
    if (nom === '' || nom === '""' || nom === "''") {
      rang += 1;
      resultat.push({ graphique: '', serie: String(rang), valeur });
      continue;
    }
    if (nom.includes(':')) continue;
    const courbe = decouperNom(nom);
    if (courbe === null || courbe.graphique === '') continue;
    resultat.push({ ...courbe, valeur });
  }
  return resultat.length === 0 ? null : resultat;
}

// Returns null for plain text, else [{ graphique, serie, valeur }] in order.
export function lireLigne(ligne) {
  if (ligne.length > LONGUEUR_MAX_LIGNE) return null;
  const texte = ligne.trim();
  if (texte === '') return null;
  if (texte.startsWith('@Graph:')) return lireGraph(texte.slice('@Graph:'.length));
  return LIGNE_NOMMEE.test(texte) ? lireNommees(texte) : lireSansNom(texte);
}
