import { useEffect, useState } from 'react';
import { creerChargeur } from './catalogue.mjs';
import { GROUPES_DEFAUT, toutRouvrir } from './groupes.mjs';

// One for the page: the index loaded is kept when #preparer unmounts the editor.
const chargeur = creerChargeur({ base: `${import.meta.env.BASE_URL}exemples/` });

// The state of the Exemples tab, above the layout: a hidden panel or tab is
// unmounted. The index is loaded the first time the tab is shown (visible).
export function useExemples(visible) {
  const [index, setIndex] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [ouverts, setOuverts] = useState(GROUPES_DEFAUT);
  const [choisi, setChoisi] = useState(null); // the id of an example

  const aCharger = visible && !index && !erreur;
  useEffect(() => {
    if (!aCharger) return undefined;
    let abandonne = false;
    chargeur.index().then(
      (lu) => !abandonne && setIndex(lu),
      (e) => !abandonne && setErreur(e),
    );
    return () => {
      abandonne = true;
    };
  }, [aCharger]);

  return {
    index,
    erreur,
    choisi,
    recherche,
    onRecherche(texte) {
      setRecherche(texte);
      setOuverts(toutRouvrir);
    },
    ouverts,
    onOuverts: setOuverts,
    onChoisir: setChoisi,
    onReessayer: () => setErreur(null),
  };
}
