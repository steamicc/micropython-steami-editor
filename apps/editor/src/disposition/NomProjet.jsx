import { useRef, useState } from 'react';
import { LONGUEUR_MAX_NOM } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';

// Project name in the header: a click turns it into a field. Enter or leaving
// the field validates; Escape cancels; an empty name keeps the old one. A long
// name is cut on the screen: it shows whole on hover, and to screen readers.
export function NomProjet({ nom, modifiable, onRenommer }) {
  const [edition, setEdition] = useState(false);
  const [saisie, setSaisie] = useState('');
  const bouton = useRef(null);

  function ouvrir() {
    setSaisie(nom);
    setEdition(true);
  }

  function fermer(valider) {
    setEdition(false);
    if (valider && saisie.trim() !== '' && saisie.trim() !== nom) onRenommer(saisie);
    // The field disappears with the focus: give it back to the button, unless it
    // already went elsewhere (a click, Tab).
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) bouton.current?.focus();
    });
  }

  if (edition) {
    return (
      <input
        className="projet-champ"
        aria-label={TEXTES.nomDuProjet}
        value={saisie}
        maxLength={LONGUEUR_MAX_NOM}
        autoFocus
        onFocus={(e) => e.target.select()}
        onChange={(e) => setSaisie(e.target.value)}
        onBlur={() => fermer(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            fermer(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            fermer(false);
          }
        }}
      />
    );
  }
  return (
    <button
      type="button"
      ref={bouton}
      className="projet-nom"
      title={TEXTES.renommerProjetTitre(nom)}
      disabled={!modifiable}
      onClick={ouvrir}
    >
      {nom}
    </button>
  );
}
