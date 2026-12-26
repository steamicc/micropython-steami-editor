// Question posée sous un bouton avant d'agir (confirmation d'une écriture
// durable, mise à jour du DAPLink, installation de MicroPython) : partagée par
// EssayerExemple et EssayerMicroPython.
import React, { useLayoutEffect, useRef } from 'react';
import { suivreDefilement } from '../essayer-micropython/defilement.mjs';
import { LIBELLES_CONFIRMATION, TITRE_CONFIRMATION } from './confirmation.mjs';
import styles from './styles.module.css';

// Élément au moins en partie dans la fenêtre.
function estALEcran(element) {
  if (!element) return false;
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
}

// Texte de la question « Lancer quand même » / « Annuler » : le titre, puis
// ce que le programme modifie.
export const confirmation = (texte) => ({
  contenu: (
    <>
      <p>
        <strong>{TITRE_CONFIRMATION}</strong>
      </p>
      <p>{texte}</p>
    </>
  ),
  boutons: LIBELLES_CONFIRMATION,
});

// Le focus passe à la question, pour que les lecteurs d'écran la lisent ;
// jamais sur le bouton d'action, qu'une touche Entrée de trop validerait.
// surReponse(valeur) : appelé au clic, le bouton cliqué va disparaître et le
// bloc reprend le focus ensuite. Le focus fait défiler la page pour montrer
// l'encart : à sa fermeture, la page revient où elle était, sauf si la
// personne l'a fait défiler entre-temps ou que le bouton qui l'a ouvert
// (blocRef) n'était pas à l'écran (defilement.mjs). Effet de mise en page : la
// position revient avant que la page ne s'affiche sans l'encart. ouverture :
// valeur dont le changement rouvre la question (refocalise).
export default function Encart({ contenu, boutons, surReponse, blocRef, ouverture }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const suivi = suivreDefilement(
      () => window.scrollY,
      () => estALEcran(blocRef.current),
    );
    suivi.ouvrir(() => ref.current?.focus());
    const surDefilement = () => suivi.surDefilement();
    window.addEventListener('scroll', surDefilement, { passive: true });
    return () => {
      window.removeEventListener('scroll', surDefilement);
      const position = suivi.fermer();
      if (position !== null) window.scrollTo(window.scrollX, position);
    };
  }, [ouverture, blocRef]);
  return (
    <div ref={ref} className={styles.encart} role="group" aria-label="Question" tabIndex={-1}>
      {contenu}
      <div className={styles.boutons}>
        {boutons.map(([valeur, libelle], i) => (
          <button
            key={valeur}
            type="button"
            className={i === 0 ? styles.bouton : styles.boutonSecondaire}
            onClick={() => surReponse(valeur)}
          >
            {libelle}
          </button>
        ))}
      </div>
    </div>
  );
}
