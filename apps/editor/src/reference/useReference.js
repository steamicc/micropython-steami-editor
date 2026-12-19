import { useEffect, useRef, useState } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { chargeurReference } from './chargeurs.mjs';

// The state of the « Référence » tab, above the layout: a hidden panel or tab is
// unmounted. The cards are loaded the first time the tab is shown (visible).
// editeur: ref of Editeur.jsx; raison: why « Insérer » is disabled, or null; cle: the code
// shown, its message goes with it; onAvis: what to say of an insertion; onRepondu: after
// « Insérer », done or refused: the message is above the code.
export function useReference({ visible, editeur, raison, cle, onAvis, onRepondu }) {
  const [donnees, setDonnees] = useState(null); // what chargeurReference gives
  const [erreur, setErreur] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [ouverte, setOuverte] = useState(null); // the id of the card shown, or null
  // Where the focus goes in the tab, once: { fiche, fonction } in the card, { retour }
  // in the list.
  const [vise, setVise] = useState(null);
  // What is said to screen readers; a space more makes it new when it is the same.
  const [annonce, setAnnonce] = useState('');
  const defilement = useRef(0);

  const aCharger = visible && !donnees && !erreur;
  useEffect(() => {
    if (!aCharger) return undefined;
    let abandonne = false;
    chargeurReference.charger().then(
      (recues) => !abandonne && setDonnees(recues),
      (e) => !abandonne && setErreur(e),
    );
    return () => {
      abandonne = true;
    };
  }, [aCharger]);

  const dire = (texte) => setAnnonce((avant) => (avant === texte ? `${texte}\u00a0` : texte));

  function annuler() {
    editeur.current?.retirer();
    // Not left on a button that is gone.
    editeur.current?.focus();
    dire(TEXTES.referenceAnnulee);
  }

  function inserer(fiche, fonction) {
    if (raison || !editeur.current) return;
    const resultat = editeur.current.inserer((texte, curseur, options) =>
      donnees.preparerInsertion(texte, curseur, fiche, fonction, options),
    );
    if (resultat.refus) {
      onAvis({ texte: resultat.refus, erreur: true, insertion: cle });
      onRepondu();
      return;
    }
    const texte = TEXTES.referenceAjoutee(resultat);
    onAvis({
      texte,
      insertion: cle,
      annonceAilleurs: true,
      libelleFermer: TEXTES.fermer,
      action: { libelle: TEXTES.annuler, executer: annuler },
    });
    dire(texte);
    onRepondu();
  }

  const ouvrir = (cible) => {
    setOuverte(cible.fiche);
    setVise(cible);
  };

  return {
    annonce,
    // From the code: the card of a name. The list does not come back where it was.
    ouvrir(cible) {
      defilement.current = null;
      // The way back is to the list: not to the results of an older search.
      setRecherche('');
      ouvrir(cible);
    },
    // For PanneauReference.
    onglet: {
      donnees,
      erreur,
      onReessayer: () => setErreur(null),
      recherche,
      onRecherche: setRecherche,
      ouverte,
      // haut: how far the list is scrolled.
      onOuvrir(cible, haut) {
        defilement.current = haut;
        ouvrir(cible);
      },
      onRetour(cible) {
        setOuverte(null);
        setVise({ ...cible, retour: true });
      },
      vise,
      onVise: () => setVise(null),
      defilement,
      raison,
      onInserer: inserer,
    },
  };
}
