// What the figures of the curves show, one per graph, ready for a component.
import { nomDeColonne } from './courbes-csv.mjs';
import { echelle, polylignes } from './courbes-trace.mjs';

export const TEXTES_FIGURES = Object.freeze({
  sansNom: 'valeurs',
  ilYa: (s) => `il y a ${s} s`,
  fin: 'dernière valeur',
  description: (noms) =>
    noms.length === 1
      ? `Courbe ${noms[0]}`
      : `Courbes ${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`,
});

const virgule = (n) => String(n).replace('.', ',');

// A bound of the scale, with as many decimals as the gap between both needs.
function borne(n, ecart) {
  const decimales = Math.min(6, Math.max(0, Math.ceil(-Math.log10(ecart)) + 1));
  return virgule(Number(n.toFixed(decimales)));
}

// In whole ms first: a rest of computation would choose between 0,9 and 1 for 950 ms.
function secondes(ms) {
  const s = Math.round(ms) / 1000;
  return virgule(s >= 10 ? Math.round(s) : Math.round(s * 10) / 10);
}

// The last finite value received up to a (NaN is a gap, not a value).
function derniere({ t, v }, a) {
  for (let i = t.length - 1; i >= 0; i--) {
    if (t[i] <= a && Number.isFinite(v[i])) return virgule(v[i]);
  }
  return '';
}

// Of the window { de, a } (fenetre) of a store of curves (courbes.mjs): [{ nom, titre, description,
// bornes: { min, max } or null, temps, series: [{ nom, titre, derniere, morceaux }] }].
// titre of a series: null when it repeats the one of its figure (print("temp:", t)), or is only a
// rank, alone (print(t)). temps: the
// start and the middle of the window, empty when it has no duration. Series and graphs that only
// have values after a (arrived during a pause) are left out.
export function figuresDesCourbes(etat, { de, a }) {
  const { ruptures } = etat;
  const duree = a - de;
  const temps = duree > 0 ? [duree, duree / 2].map((ms) => TEXTES_FIGURES.ilYa(secondes(ms))) : [];
  const figures = [];
  for (const g of etat.graphiques) {
    const series = g.series.filter((s) => s.t.length > 0 && s.t[0] <= a);
    if (series.length === 0) continue;
    const bornes = echelle(series, { de, a });
    const ecart = bornes && bornes.max - bornes.min;
    figures.push({
      nom: g.nom,
      titre: g.nom || TEXTES_FIGURES.sansNom,
      description: TEXTES_FIGURES.description(
        series.map((s) => nomDeColonne({ graphique: g.nom, serie: s.nom }, series.length === 1)),
      ),
      bornes: bornes && { min: borne(bornes.min, ecart), max: borne(bornes.max, ecart) },
      temps,
      series: series.map((s) => ({
        nom: s.nom,
        titre: series.length === 1 && (s.nom === g.nom || g.nom === '') ? null : s.nom,
        derniere: derniere(s, a),
        morceaux: bornes ? polylignes(s, { de, a, ...bornes, ruptures }) : [],
      })),
    });
  }
  return figures;
}
