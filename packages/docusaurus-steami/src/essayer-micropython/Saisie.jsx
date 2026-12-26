// Ligne « >>> » sous la console : commander la carte sans quitter la page
// (commande.mjs). Le texte et les commandes précédentes sont ceux de ce bloc.
import React, { useLayoutEffect, useRef, useState } from 'react';
import communs from '../essayer-exemple/styles.module.css';
import { suiteDeBloc } from './commande.mjs';
import styles from './styles.module.css';

const AIDES = {
  prete: 'Taper une commande, par exemple 20 + 22, puis Entrée',
  commande: 'Commande en cours…',
  programme: 'Possible une fois le programme arrêté',
  deconnectee: 'Carte déconnectée : relancer le programme',
  occupee: 'Carte occupée…',
};
const LIGNES_MAX = 6;

// etat : etatSaisie() ; envoyer(texte) : true si la commande est partie ;
// interrompre() : arrête la commande en cours.
export default function Saisie({ etat, dansLeBloc, envoyer, interrompre }) {
  const [texte, setTexte] = useState('');
  const historique = useRef([]);
  const rang = useRef(0);
  const champ = useRef(null);
  // Texte mis dans le champ par une touche : le curseur va à la fin.
  const alaFin = useRef(false);
  const prete = etat === 'prete';

  useLayoutEffect(() => {
    if (!alaFin.current) return;
    alaFin.current = false;
    champ.current.setSelectionRange(texte.length, texte.length);
  }, [texte]);

  function remplacer(nouveau) {
    if (nouveau === texte) return;
    alaFin.current = true;
    setTexte(nouveau);
  }

  function valider() {
    if (!prete || !texte.trim()) return;
    const commande = texte.trimEnd();
    if (historique.current.at(-1) !== commande) historique.current.push(commande);
    rang.current = historique.current.length;
    setTexte('');
    void envoyer(commande).then((partie) => {
      if (!partie) setTexte((actuel) => actuel || commande);
    });
  }

  function parcourir(pas) {
    const suivant = rang.current + pas;
    if (suivant < 0 || suivant > historique.current.length) return;
    rang.current = suivant;
    remplacer(historique.current[suivant] ?? '');
  }

  function surTouche(evenement) {
    const { key, shiftKey, ctrlKey, currentTarget } = evenement;
    if (evenement.nativeEvent.isComposing) return;
    if (key === 'Enter' && !shiftKey) {
      evenement.preventDefault();
      if (!prete && etat !== 'commande') return;
      const { selectionStart, selectionEnd, value } = currentTarget;
      const aLaFin = selectionStart === value.length && selectionEnd === value.length;
      const suite = aLaFin ? suiteDeBloc(value) : null;
      if (suite === null) valider();
      else remplacer(value + suite);
    } else if (key === 'c' && ctrlKey && etat === 'commande') {
      if (currentTarget.selectionStart === currentTarget.selectionEnd) interrompre();
    } else if ((key === 'ArrowUp' || key === 'ArrowDown') && !shiftKey && !ctrlKey) {
      // Dans plusieurs lignes, les flèches déplacent le curseur.
      const { selectionStart, selectionEnd, value } = currentTarget;
      const monte = key === 'ArrowUp';
      const reste = monte ? value.slice(0, selectionStart) : value.slice(selectionEnd);
      if (reste.includes('\n')) return;
      evenement.preventDefault();
      parcourir(monte ? -1 : 1);
    }
  }

  return (
    <div className={`${styles.saisie} ${dansLeBloc ? styles.dansLeBloc : ''}`}>
      <span className={styles.invite} aria-hidden="true">
        {'>>>'}
      </span>
      {/* En lecture seule plutôt que désactivé : le focus reste dans le champ. Pendant une
          commande, la suivante peut déjà s'écrire ; Entrée attend la fin. */}
      <textarea
        ref={champ}
        className={styles.champ}
        rows={Math.min(texte.split('\n').length, LIGNES_MAX)}
        aria-label="Commande Python pour la carte"
        placeholder={AIDES[etat]}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        readOnly={!prete && etat !== 'commande'}
        value={texte}
        onChange={(evenement) => setTexte(evenement.target.value)}
        onKeyDown={surTouche}
      />
      {etat === 'commande' && (
        <button
          type="button"
          className={`${communs.boutonSecondaire} ${styles.interrompre}`}
          onClick={() => {
            interrompre();
            champ.current?.focus({ preventScroll: true });
          }}
        >
          Interrompre
        </button>
      )}
    </div>
  );
}
