// Time window, value scale and SVG polylines for the curves.
export const DUREES = [
  { id: '10s', ms: 10000 },
  { id: '30s', ms: 30000 },
  { id: '1min', ms: 60000 },
  { id: 'tout', ms: null },
];
export const DUREE_DEFAUT = '30s';

export function fenetre({ debut, fin, duree }) {
  const d = DUREES.find((x) => x.id === duree) ?? DUREES.find((x) => x.id === DUREE_DEFAUT);
  return { de: d.ms === null ? debut : fin - d.ms, a: fin };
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
  if (min === max) {
    // Relative span, so that huge constants still differ after the shift.
    const d = Math.max(1, Math.abs(min) * Number.EPSILON * 4);
    return { min: min - d, max: max + d };
  }
  // Halves keep the range finite for values near the float limits.
  const marge = (max / 2 - min / 2) * 0.1;
  const lo = min - marge;
  const hi = max + marge;
  return { min: Number.isFinite(lo) ? lo : min, max: Number.isFinite(hi) ? hi : max };
}

const arrondi = (n) => Math.round(n * 10) / 10;

// ruptures: the times at which the curve is cut (courbes.mjs), in order.
export function polylignes(
  serie,
  { de, a, min, max, ruptures = [], largeur = 1000, hauteur = 100 },
) {
  const demi = max / 2 - min / 2;
  if (!(demi > 0) || !Number.isFinite(demi)) return [];
  const morceaux = [];
  let colEmise = null; // last column that emitted points, and how many
  let emis = 0;
  let points = [];
  let col = null;
  let bas = null; // lowest and highest sample of the current column
  let haut = null;

  const vider = () => {
    if (!bas) return;
    if (colEmise !== col) {
      colEmise = col;
      emis = 0;
    }
    const cand = bas.i === haut.i ? [bas] : bas.i < haut.i ? [bas, haut] : [haut, bas];
    // At most 2 points per column, even when gaps split it into pieces.
    for (const p of cand.slice(0, 2 - emis)) {
      points.push(`${p.x},${p.y}`);
      emis++;
    }
    bas = haut = col = null;
  };
  const finir = () => {
    vider();
    if (points.length) morceaux.push(points.join(' '));
    points = [];
  };

  const { t, v } = serie;
  let coupe = 0; // the next cut
  for (let i = premier(t, de); i < t.length && t[i] <= a; i++) {
    if (t[i] >= ruptures[coupe]) {
      finir();
      while (t[i] >= ruptures[coupe]) coupe++;
    }
    if (!Number.isFinite(v[i])) {
      finir();
      continue;
    }
    const fx = a > de ? ((t[i] - de) / (a - de)) * largeur : largeur / 2;
    const c = Math.min(Math.floor(fx), largeur - 1);
    if (c !== col) {
      vider();
      col = c;
    }
    const p = {
      i,
      v: v[i],
      x: arrondi(fx),
      y: arrondi(((max / 2 - v[i] / 2) / demi) * hauteur),
    };
    if (!bas || p.v < bas.v) bas = p;
    if (!haut || p.v > haut.v) haut = p;
  }
  finir();
  return morceaux;
}
