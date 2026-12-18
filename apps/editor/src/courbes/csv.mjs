// The curves as a CSV a French spreadsheet opens directly: ';' separator,
// decimal comma, CRLF line ends and a BOM so the accents survive.
import { nomDeTelechargement } from '../projet/archive.mjs';

const BOM = '\uFEFF';

export function nomDeColonne({ graphique, serie }) {
  if (graphique === '') return serie;
  return graphique === serie ? graphique : `${graphique}.${serie}`;
}

// RFC 4180: a field holding the separator, a quote or a line end goes between
// double quotes, its own quotes doubled (free @Graph names can hold them).
function champ(texte) {
  return /[;"\r\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

function cellule(valeur) {
  return Number.isNaN(valeur) ? '' : String(valeur).replace('.', ',');
}

export function csvDesCourbes(etat) {
  const colonnes = [];
  const index = new Map();
  for (const { valeurs } of etat.lignes) {
    for (const v of valeurs) {
      const nom = nomDeColonne(v);
      if (!index.has(nom)) {
        index.set(nom, colonnes.length);
        colonnes.push(nom);
      }
    }
  }
  let texte = `${BOM}${['temps (s)', ...colonnes.map(champ)].join(';')}\r\n`;
  for (const { t, valeurs } of etat.lignes) {
    const cases = new Array(colonnes.length).fill('');
    for (const v of valeurs) cases[index.get(nomDeColonne(v))] = cellule(v.valeur);
    const temps = ((t - etat.debut) / 1000).toFixed(3).replace('.', ',');
    texte += `${[temps, ...cases].join(';')}\r\n`;
  }
  return texte;
}

export function nomDuCsv(nomProjet) {
  return nomDeTelechargement(`${nomProjet}-courbes`, 'csv');
}
