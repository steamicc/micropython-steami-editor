// Time window, value scale and SVG polylines for the curves.
export const DUREES = [
  { id: '10s', ms: 10000 },
  { id: '30s', ms: 30000 },
  { id: '1min', ms: 60000 },
  { id: 'tout', ms: null },
];
export const DUREE_DEFAUT = '30s';

export function fenetre({ debut, fin, duree }) {
  const ms = DUREES.find((d) => d.id === duree)?.ms ?? null;
  return { de: ms === null ? debut : fin - ms, a: fin };
}

// First index whose t is >= de (t is sorted ascending).
function premier(t, de) {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t[mid] < de) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function echelle(series, { de, a }) {
  let min = Infinity;
  let max = -Infinity;
  for (const s of series) {
    for (let i = premier(s.t, de); i < s.t.length && s.t[i] <= a; i++) {
      const v = s.v[i];
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (min === Infinity) return null;
  if (min === max) return { min: min - 1, max: max + 1 };
  const marge = (max - min) * 0.05;
  return { min: min - marge, max: max + marge };
}

const arrondi = (n) => Math.round(n * 10) / 10;

export function polylignes(serie, { de, a, min, max, largeur = 1000, hauteur = 100 }) {
  const morceaux = [];
  let points = [];
  let col = null;
  let bas = null; // lowest and highest sample of the current column
  let haut = null;

  const vider = () => {
    if (!bas) return;
    const deux = bas.i !== haut.i;
    const [p, q] = bas.i < haut.i ? [bas, haut] : [haut, bas];
    points.push(`${p.x},${p.y}`);
    if (deux) points.push(`${q.x},${q.y}`);
    bas = haut = col = null;
  };
  const finir = () => {
    vider();
    if (points.length) morceaux.push(points.join(' '));
    points = [];
  };

  const { t, v } = serie;
  for (let i = premier(t, de); i < t.length && t[i] <= a; i++) {
    if (!Number.isFinite(v[i])) {
      finir();
      continue;
    }
    const fx = ((t[i] - de) / (a - de)) * largeur;
    const c = Math.min(Math.floor(fx), largeur - 1);
    if (c !== col) {
      vider();
      col = c;
    }
    const p = {
      i,
      v: v[i],
      x: arrondi(fx),
      y: arrondi(((max - v[i]) / (max - min)) * hauteur),
    };
    if (!bas || p.v < bas.v) bas = p;
    if (!haut || p.v > haut.v) haut = p;
  }
  finir();
  return morceaux;
}
