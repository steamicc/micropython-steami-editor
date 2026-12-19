// Timing diagrams of a logic analyser capture: SVG step polylines, zoom,
// measurements and the CSV export. Pure functions, no UI.
import { nomDeTelechargement } from '../projet/archive.mjs';

const BOM = '\uFEFF';
const LARGEUR_MIN = 20;

const arrondi = (n) => Math.round(n * 10) / 10;

// Points of the step polyline for samples [de, a): sample `de` is at x = 0 and
// sample `a` at x = largeur, level 1 at y = haut and level 0 at y = bas. With
// more samples than columns, a column holds at most 2 points: a column that
// contains both levels is a full vertical line.
export function marches(echantillons, voie, { de, a, largeur = 1000, haut = 4, bas = 20 }) {
  de = Math.max(0, de);
  a = Math.min(a, echantillons.length);
  const n = a - de;
  if (!(n > 0)) return '';
  const niveau = (i) => (echantillons[i] >> voie) & 1;
  const y = (v) => (v ? haut : bas);
  const points = [];

  if (n <= largeur) {
    // Every sample is at least one column wide: the exact staircase.
    let precedent = niveau(de);
    points.push([0, y(precedent)]);
    for (let i = de + 1; i < a; i++) {
      const v = niveau(i);
      if (v === precedent) continue;
      const x = arrondi(((i - de) / n) * largeur);
      points.push([x, y(precedent)], [x, y(v)]);
      precedent = v;
    }
    points.push([largeur, y(precedent)]);
  } else {
    let precedent = niveau(de);
    let i = de;
    for (let c = 0; c < largeur; c++) {
      // Samples whose column is c (ceil: the first sample of the next column).
      const fin = c === largeur - 1 ? a : de + Math.ceil(((c + 1) * n) / largeur);
      let zero = false;
      let un = false;
      let dernier = precedent;
      for (; i < fin; i++) {
        dernier = niveau(i);
        if (dernier) un = true;
        else zero = true;
      }
      // The last column sits at x = largeur so the line ends at the right edge.
      const x = c === largeur - 1 ? largeur : c;
      if (un && zero) {
        points.push([x, y(precedent)], [x, y(!precedent)]);
      } else {
        if (dernier !== precedent) points.push([x, y(precedent)]);
        points.push([x, y(dernier)]);
      }
      precedent = dernier;
    }
  }

  // A point between two others at the same height adds nothing.
  const gardes = points.filter(
    (p, k) =>
      k === 0 ||
      k === points.length - 1 ||
      !(points[k - 1][1] === p[1] && points[k + 1][1] === p[1]),
  );
  return gardes.map(([x, v]) => `${x},${v}`).join(' ');
}

// facteur < 1 zooms in, > 1 zooms out; the sample `centre` keeps its relative
// position in the window when the bounds allow it.
export function zoomer({ de, a }, facteur, centre, n) {
  const largeur = a - de;
  const min = Math.min(LARGEUR_MIN, n);
  const nouvelle = Math.min(n, Math.max(min, Math.round(largeur * facteur)));
  const rapport = largeur > 0 ? (centre - de) / largeur : 0.5;
  const debut = Math.min(Math.max(0, Math.round(centre - rapport * nouvelle)), n - nouvelle);
  return { de: debut, a: debut + nouvelle };
}

// The level of a channel at sample i, null past the last one.
export function niveauA({ echantillons }, voie, i) {
  return i >= 0 && i < echantillons.length ? (echantillons[i] >> voie) & 1 : null;
}

// Does any channel change between samples a and b? Without an edge, the time
// between them cannot be a period.
export function changeEntre({ echantillons }, a, b) {
  const debut = Math.min(a, b);
  const fin = Math.min(Math.max(a, b), echantillons.length - 1);
  for (let i = debut + 1; i <= fin; i++) {
    if (echantillons[i] !== echantillons[i - 1]) return true;
  }
  return false;
}

// Moves a cursor with the keyboard: a 200th of the window (one sample at least,
// once zoomed in), a 10th with Page Up and Page Down, the ends of the capture
// with Home and End. null for any other key. A cursor not placed yet starts
// from the middle of the window. The window follows a cursor that leaves it.
export function deplacer({ de, a }, position, touche, n) {
  const largeur = a - de;
  const pas = Math.max(1, Math.round(largeur / 200));
  const page = Math.max(1, Math.round(largeur / 10));
  const depart = position ?? Math.round((de + a) / 2);
  const cible = {
    ArrowLeft: depart - pas,
    ArrowDown: depart - pas,
    ArrowRight: depart + pas,
    ArrowUp: depart + pas,
    PageDown: depart - page,
    PageUp: depart + page,
    Home: 0,
    End: n,
  }[touche];
  if (cible === undefined) return null;
  const i = Math.min(n, Math.max(0, cible));
  if (i >= de && i <= a) return { i, de, a };
  const debut = i < de ? i : i - largeur;
  return { i, de: debut, a: debut + largeur };
}

// The interval is [min(a, b), max(a, b)); a and b are sample indexes.
export function mesurer({ frequence, echantillons }, { a, b, voie }) {
  const debut = Math.min(a, b);
  const fin = Math.max(a, b);
  const duree = (fin - debut) / frequence;
  let hauts = 0;
  for (let i = debut; i < fin; i++) hauts += (echantillons[i] >> voie) & 1;
  return {
    duree,
    frequence: a === b ? null : 1 / duree,
    rapportCyclique: a === b ? null : hauts / (fin - debut),
  };
}

// A CSV a French spreadsheet opens directly (same format as the curves).
export function csvDeCapture({ broches, frequence, echantillons }) {
  let texte = `${BOM}${['temps (ms)', ...broches].join(';')}\r\n`;
  for (let i = 0; i < echantillons.length; i++) {
    const temps = ((i / frequence) * 1000).toFixed(3).replace('.', ',');
    const valeurs = broches.map((_, k) => (echantillons[i] >> k) & 1);
    texte += `${[temps, ...valeurs].join(';')}\r\n`;
  }
  return texte;
}

export function nomDuCsvCapture(nomProjet) {
  return nomDeTelechargement(`${nomProjet}-analyseur`, 'csv');
}
