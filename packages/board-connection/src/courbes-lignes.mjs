// Reads one line printed by a program (MicroPython `print`) as numbers to plot.
// A line is either all named pairs (`temp: 21.5 accel.x: 0.1`) or all unnamed
// numbers (`21.5`, `1, 2`, `(1, 2)`, `[1, 2]`, `(7,)`); a mix is plain text. The
// pairs may be written for a reader: `Temps de réaction : 250 ms`, `21.5 °C`.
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

// The units that may follow a number. A closed list: any word there would turn
// sentences into measures (`Erreur : 5 essais`).
const UNITES = [
  ...['°C', '°F', 'C', 'F', 'K', '%', 'hPa', 'kPa', 'Pa', 'mbar', 'bar'],
  ...['mm', 'cm', 'm', 'km', 'µm', 'mm/s', 'cm/s', 'm/s', 'km/h', 'm/s²', 'm/s2'],
  ...['g', 'mg', 'kg', 'N', '°', 'deg', 'rad', '°/s', 'deg/s', 'dps', 'rad/s', 'tr/min', 'rpm'],
  ...['µs', 'us', 'ms', 's', 'min', 'h', 'Hz', 'kHz', 'MHz', 'bpm', 'dB', 'dBm', 'dBFS'],
  ...[
    'uV',
    'µV',
    'mV',
    'V',
    'uA',
    'µA',
    'mA',
    'A',
    'mAh',
    'Ah',
    'uW',
    'µW',
    'mW',
    'W',
    'mWh',
    'Wh',
  ],
  ...['J', 'kJ', 'ohm', 'ohms', 'Ω', 'kΩ', 'uT', 'µT', 'mT', 'T', 'G', 'lx', 'lux', 'ppm', 'ppb'],
  ...['µg/m³', 'ug/m3', 'L', 'mL', 'pH', 'px'],
];
const UNITE = `(?:${[...UNITES].sort((a, b) => b.length - a.length).join('|')})`;
// Words, none starting with a digit: `Tour 3 : 12 ms` would be one graph per turn.
const MOT = "[\\p{L}_][\\p{L}\\p{N}_'’\\-]*";
const NOM_LONG = `${MOT}(?:(?:\\s+|\\.)${MOT})*`;
const ENTRE_MESURES = '(?:\\s*[,;|]\\s*|\\s+-\\s+|\\s+|$)';
// One measure, from where the one before ends. A unit is not one when a colon
// follows: in `t: 1 s: 2`, s is the next name.
const MESURE = new RegExp(
  `(${NOM_LONG})(?:\\s*\\((${UNITE})\\))?\\s*:\\s*(${NOMBRE})` +
    `(?:\\s*(${UNITE})(?=[\\s,;|]|$)(?!\\s*:))?${ENTRE_MESURES}`,
  'uy',
);
const SEUL_AVEC_UNITE = new RegExp(`^(${NOMBRE})\\s*(${UNITE})$`);
// Of a single number with its unit, in the figure and in the CSV.
const SANS_NOM = 'valeur';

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

// Null unless the whole line is measures.
function lireMesures(ligne) {
  const seul = SEUL_AVEC_UNITE.exec(ligne);
  if (seul) {
    const nom = `${SANS_NOM} (${seul[2]})`;
    return [{ graphique: nom, serie: nom, valeur: enNombre(seul[1]) }];
  }
  const resultat = [];
  MESURE.lastIndex = 0;
  while (MESURE.lastIndex < ligne.length) {
    const lue = MESURE.exec(ligne);
    if (!lue) return null;
    const [, nom, avant, nombre, apres] = lue;
    const { graphique, serie } = decouperNom(nom.replace(/\s+/g, ' '));
    const unite = avant ?? apres;
    const avecUnite = (texte) => (unite ? `${texte} (${unite})` : texte);
    resultat.push({
      graphique: avecUnite(graphique),
      serie: nom.includes('.') ? serie : avecUnite(serie),
      valeur: enNombre(nombre),
    });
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
  if (LIGNE_NOMMEE.test(texte)) return lireNommees(texte);
  return lireSansNom(texte) ?? lireMesures(texte);
}

// A table, as the programs that fill a CSV file print it: a head (`temps_s;distance_mm`), then
// rows of as many cells (`0;312`).
const TITRE = /^[\p{L}_][^;"]*$/u;
// The columns that say which row it is, not a measure.
const REPERES = new Set(['serie', 'essai', 'point', 'reprise']);
const MS = { temps_ms: 1, temps_s: 1000 };

// The head of a table: { noms, temps }, or null. temps: { rang, ms }, the column that holds the
// time of the row; in the last column, it is what the program measures.
export function lireEntete(ligne) {
  if (ligne.length > LONGUEUR_MAX_LIGNE) return null;
  const noms = ligne.split(';').map((nom) => nom.trim());
  if (noms.length < 2 || !noms.every((nom) => TITRE.test(nom))) return null;
  const rang = noms.slice(0, -1).findIndex((nom) => Object.hasOwn(MS, nom));
  return { noms, temps: rang < 0 ? null : { rang, ms: MS[noms[rang]] } };
}

// A row of the table of this head: { temps, valeurs }, or null. temps: in milliseconds, null
// without a column for it. valeurs: as lireLigne, one graph per column; horsCourbe: a mark, a text
// or the time, for the CSV only.
export function lireTableau(ligne, entete) {
  if (!entete || ligne.length > LONGUEUR_MAX_LIGNE) return null;
  const cases = ligne.split(';').map((texte) => texte.trim());
  if (cases.length !== entete.noms.length || cases.includes('')) return null;
  const valeurs = cases.map((texte, i) => {
    const nom = entete.noms[i];
    const nombre = SEUL.test(texte);
    const horsCourbe = !nombre || REPERES.has(nom) || i === entete.temps?.rang;
    return {
      ...{ graphique: nom, serie: nom, valeur: nombre ? enNombre(texte) : texte },
      ...(horsCourbe && { horsCourbe }),
    };
  });
  if (valeurs.every((v) => v.horsCourbe)) return null;
  if (!entete.temps) return { temps: null, valeurs };
  const temps = valeurs[entete.temps.rang].valeur * entete.temps.ms;
  return Number.isFinite(temps) ? { temps, valeurs } : null;
}
