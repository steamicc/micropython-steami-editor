// The curves as a CSV a French spreadsheet opens directly: ';' separator,
// decimal comma, CRLF line ends and a BOM so the accents survive.

const BOM = '\uFEFF';

// Values without a name have ranks, from 1; seule: there is only one of them.
export function nomDeColonne({ graphique, serie }, seule = false) {
  if (graphique === '') return seule ? 'valeur' : `valeur ${serie}`;
  return graphique === serie ? graphique : `${graphique}.${serie}`;
}

// RFC 4180: a field holding the separator, a quote or a line end goes between
// double quotes, its own quotes doubled (free @Graph names can hold them).
function champ(texte) {
  return /[;"\r\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

function cellule(valeur) {
  if (typeof valeur === 'string') return champ(valeur);
  return Number.isNaN(valeur) ? '' : String(valeur).replace('.', ',');
}

export function csvDesCourbes(etat) {
  const colonnes = [];
  const index = new Map();
  const cle = ({ graphique, serie }) => `${graphique}\0${serie}`;
  for (const { valeurs } of etat.lignes) {
    for (const v of valeurs) {
      if (!index.has(cle(v))) {
        index.set(cle(v), colonnes.length);
        colonnes.push(v);
      }
    }
  }
  const seule = colonnes.filter((c) => c.graphique === '').length === 1;
  const noms = colonnes.map((c) => champ(nomDeColonne(c, seule)));
  let texte = `${BOM}${['temps (s)', ...noms].join(';')}\r\n`;
  for (const { t, valeurs } of etat.lignes) {
    const cases = new Array(colonnes.length).fill('');
    for (const v of valeurs) cases[index.get(cle(v))] = cellule(v.valeur);
    const temps = ((t - etat.debut) / 1000).toFixed(3).replace('.', ',');
    texte += `${[temps, ...cases].join(';')}\r\n`;
  }
  return texte;
}
