// La courbe d'une mesure sur trente secondes. Décor, comme les dessins : la valeur et l'échelle
// sont écrites à côté.
import React from 'react';
import { partDe } from './mesures.mjs';
import styles from './styles.module.css';

const LARGEUR = 600;
const HAUT = 3;
const BAS = 45;

const chemin = (points, echelle, valeurDe) =>
  `M${points
    .map(
      ({ x, v }) =>
        `${(x * LARGEUR).toFixed(1)} ${(BAS - (BAS - HAUT) * partDe(valeurDe(v), echelle)).toFixed(1)}`,
    )
    .join('L')}`;

export default function Courbe({ points, echelle }) {
  const axes = Array.isArray(points[0]?.v);
  const seule = points.length && !axes ? chemin(points, echelle, (v) => v) : null;
  return (
    <svg
      className={styles.courbe}
      viewBox={`0 0 ${LARGEUR} 48`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.bords} d={`M0 0.5H${LARGEUR}M0 47.5H${LARGEUR}`} />
      {seule && (
        <>
          <path
            className={styles.dessous}
            d={`${seule}L${LARGEUR} 48L${(points[0].x * LARGEUR).toFixed(1)} 48Z`}
          />
          <path className={styles.ligne} d={seule} />
        </>
      )}
      {axes &&
        ['x', 'y', 'z'].map((axe, i) => (
          <path
            key={axe}
            className={styles.ligne}
            data-axe={axe}
            d={chemin(points, echelle, (v) => v[i])}
          />
        ))}
    </svg>
  );
}
