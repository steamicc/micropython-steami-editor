// Un graphique des nombres qu'un programme affiche : son nom, sa légende, ses courbes, le temps.
// Le même dans l'éditeur, dans la carte simulée et sous « Essayer sur la carte ».
import React from 'react';
import { TEXTES_FIGURES } from '@steamicc/board-connection/courbes-figures';
import './figure.css';

// Celles de figure.css, dans cet ordre.
const COULEURS = 6;
const couleur = (i) => `var(--courbe-${(i % COULEURS) + 1})`;

// figure : figuresDesCourbes() de @steamicc/board-connection.
export default function Figure({ figure }) {
  const { titre, description, bornes, temps, series } = figure;
  return (
    // Nommée par son nom seul : la légende, dans figcaption, change à chaque mesure.
    <figure className="courbes-figure" aria-label={titre}>
      <figcaption className="courbes-entete">
        <span className="courbes-nom">{titre}</span>
        <ul className="courbes-legende">
          {series.map((s, i) => (
            <li key={s.nom}>
              <span className="courbes-puce" style={{ background: couleur(i) }} />
              {s.titre !== null && <span className="courbes-serie-nom">{s.titre}</span>}
              <span className="courbes-serie-valeur">{s.derniere}</span>
            </li>
          ))}
        </ul>
      </figcaption>
      <div className="courbes-bornes" aria-hidden="true">
        <span>{bornes?.max}</span>
        <span>{bornes?.min}</span>
      </div>
      <svg
        className="courbes-svg"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={description}
      >
        <line
          x1="0"
          y1="50"
          x2="1000"
          y2="50"
          className="courbes-repere"
          vectorEffect="non-scaling-stroke"
        />
        {series.map((s, i) =>
          s.morceaux.map((points, j) => (
            <polyline
              key={`${s.nom}-${j}`}
              points={points}
              fill="none"
              style={{ stroke: couleur(i) }}
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
      </svg>
      <div className="courbes-temps" aria-hidden="true">
        {temps.map((texte) => (
          <span key={texte}>{texte}</span>
        ))}
        <span className="courbes-temps-fin">{TEXTES_FIGURES.fin}</span>
      </div>
    </figure>
  );
}
