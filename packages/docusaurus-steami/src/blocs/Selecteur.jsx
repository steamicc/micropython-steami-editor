// Une rangée de boutons dont un seul est choisi : l'affichage du programme, l'éditeur de blocs.
import React from 'react';
import styles from './styles.module.css';

export default function Selecteur({ nom, boutons, choisi, surChoix, classe, attributs }) {
  return (
    <div className={`${styles.onglets} ${classe ?? ''}`} aria-label={nom} {...attributs?.liste}>
      {boutons.map(({ id, libelle }) => (
        <button
          key={id}
          type="button"
          className={`${styles.onglet} ${choisi === id ? styles.actif : ''}`}
          onClick={(evenement) => surChoix(id, evenement)}
          {...attributs?.bouton(id)}
        >
          {libelle}
        </button>
      ))}
    </div>
  );
}
