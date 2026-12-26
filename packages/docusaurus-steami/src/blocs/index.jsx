// <Blocs sample="carte/version" alt="…" /> : le programme d'un sample de
// micropython-steami-sample en blocs (image static/blocs/carte__version.svg)
// avec son code MicroPython régénéré, un lien qui l'ouvre dans l'éditeur de
// blocs de Vittascience, un autre vers l'exemple dans STeaMi Python et le bouton
// « Essayer sur la carte », le tout dans le
// cadre d'EssayerMicroPython. confirmation="…" (facultatif) : ce que le
// programme modifie durablement, demandé avant de le lancer. Données :
// manifeste et codes publiés par plugins/blocs du site ; un sample absent du
// manifeste fait échouer le build.
import React, { useEffect, useState } from 'react';
import CodeBlock from '@theme/CodeBlock';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { usePluginData } from '@docusaurus/useGlobalData';
import EssayerMicroPython from '../essayer-micropython/index.jsx';
import {
  ONGLETS,
  entreeDuManifeste,
  fichierBlocs,
  ongletInitial,
  proprietesEssai,
} from './logique.mjs';
import styles from './styles.module.css';

const LIBELLES = { blocs: 'Blocs', micropython: 'MicroPython' };

export default function Blocs({ sample, alt, confirmation }) {
  const { code } = entreeDuManifeste(usePluginData('wiki-blocs'), sample);
  if (!alt) {
    throw new Error(`<Blocs sample="${sample}"> : l'attribut alt est obligatoire.`);
  }
  const fichier = fichierBlocs(sample);
  const image = useBaseUrl(`/blocs/${fichier}.svg`);
  const [onglet, setOnglet] = useState('blocs');
  useEffect(() => {
    // Au montage : le rendu serveur ne connaît pas le fragment de l'adresse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnglet(ongletInitial(window.location.hash));
  }, []);
  const id = (nom, role) => `blocs-${fichier}-${role}-${nom}`;
  // Le cadre, la barre de commandes (Essayer, Vittascience, état de la carte)
  // et tout le comportement de la carte sont ceux d'EssayerMicroPython ; ce
  // composant ne fournit que le corps : sélecteur et panneaux. « Essayer » lance
  // toujours le code régénéré, quel que soit l'onglet affiché.
  return (
    <EssayerMicroPython {...proprietesEssai(sample, code, confirmation)}>
      <div className={styles.corps}>
        <div className={styles.onglets} role="tablist" aria-label="Affichage du programme">
          {ONGLETS.map((nom) => (
            <button
              key={nom}
              type="button"
              role="tab"
              id={id(nom, 'onglet')}
              aria-selected={onglet === nom}
              aria-controls={id(nom, 'panneau')}
              className={`${styles.onglet} ${onglet === nom ? styles.actif : ''}`}
              onClick={() => setOnglet(nom)}
            >
              {LIBELLES[nom]}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          id={id('blocs', 'panneau')}
          aria-labelledby={id('blocs', 'onglet')}
          hidden={onglet !== 'blocs'}
          className={styles.panneauImage}
        >
          <img className={styles.image} src={image} alt={alt} />
        </div>
        <div
          role="tabpanel"
          id={id('micropython', 'panneau')}
          aria-labelledby={id('micropython', 'onglet')}
          hidden={onglet !== 'micropython'}
          className={styles.panneauCode}
        >
          <CodeBlock language="python">{code}</CodeBlock>
        </div>
      </div>
    </EssayerMicroPython>
  );
}
