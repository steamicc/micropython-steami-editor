// Une rangée de boutons dont un seul est choisi : l'affichage du programme, l'éditeur de blocs.
import React, { useRef } from 'react';
import { ongletVise } from './logique.mjs';
import styles from './styles.module.css';

export default function Selecteur({ nom, boutons, choisi, surChoix, classe, attributs }) {
  const liste = useRef(null);
  const estOnglets = attributs?.liste?.role === 'tablist';

  function surTouche(evenement) {
    if (!estOnglets) return;
    const actif = boutons.findIndex(({ id }) => id === choisi);
    const cible = ongletVise(evenement.key, actif, boutons.length);
    if (cible === null) return;
    evenement.preventDefault();
    surChoix(boutons[cible].id, evenement);
    liste.current?.querySelectorAll('[role="tab"]')[cible]?.focus();
  }

  return (
    <div
      ref={liste}
      className={`${styles.onglets} ${classe ?? ''}`}
      aria-label={nom}
      onKeyDown={estOnglets ? surTouche : undefined}
      {...attributs?.liste}
    >
      {boutons.map(({ id, libelle }) => (
        <button
          key={id}
          type="button"
          className={`${styles.onglet} ${choisi === id ? styles.actif : ''}`}
          tabIndex={estOnglets ? (choisi === id ? 0 : -1) : undefined}
          onClick={(evenement) => surChoix(id, evenement)}
          {...attributs?.bouton(id)}
        >
          {libelle}
        </button>
      ))}
    </div>
  );
}
