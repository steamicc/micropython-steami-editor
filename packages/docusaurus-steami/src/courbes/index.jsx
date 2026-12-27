// Les courbes des nombres qu'un programme affiche, repliées sous sa sortie, et leur export CSV.
// Rien tant que le programme n'a pas affiché deux mesures.
//
//   <Courbes courbes={creerCourbes()} nom="pendule" classeBouton="…" />
import React, { useState, useSyncExternalStore } from 'react';
import { csvDesCourbes } from '@steamicc/board-connection/courbes-csv';
import { figuresDesCourbes } from '@steamicc/board-connection/courbes-figures';
import Figure from './Figure.jsx';
import { TEXTES_COURBES } from './textes.mjs';
import { telechargerOctets } from '@steamicc/board-connection/telechargement';

const MESURES_MIN = 2;

// courbes : creerCourbes() de @steamicc/board-connection. nom : celui du fichier, sans extension.
// classeBouton : celle des boutons de l'hôte.
export default function Courbes({ courbes, nom, classeBouton }) {
  // Change à chaque mesure : le contenu, lui, est modifié sur place.
  useSyncExternalStore(
    courbes.abonner,
    () => courbes.version,
    () => 0,
  );
  const [ouvertes, setOuvertes] = useState(false);
  const { etat } = courbes;
  if (etat.lignes.length < MESURES_MIN) return null;
  const telecharger = () =>
    telechargerOctets({
      nom: `${nom}-courbes.csv`,
      octets: csvDesCourbes(etat),
      type: 'text/csv;charset=utf-8',
    });
  return (
    <details
      className="courbes-du-programme"
      open={ouvertes}
      onToggle={(evenement) => setOuvertes(evenement.currentTarget.open)}
    >
      <summary>{TEXTES_COURBES.titre}</summary>
      {ouvertes && (
        <>
          {etat.ignores && <p>{TEXTES_COURBES.ignores}</p>}
          {figuresDesCourbes(etat, { de: etat.debut, a: etat.lignes.at(-1).t }).map((figure) => (
            <Figure key={figure.nom} figure={figure} />
          ))}
          <button type="button" className={classeBouton} onClick={telecharger}>
            {TEXTES_COURBES.telecharger}
          </button>
        </>
      )}
    </details>
  );
}
