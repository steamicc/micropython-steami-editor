import { useEffect, useState } from 'react';
import { creerChargeur } from './catalogue.mjs';
import { GROUPES_DEFAUT, ouvrirGroupe, toutRouvrir } from './groupes.mjs';

// One for the page: the index loaded is kept when #preparer unmounts the editor.
const chargeur = creerChargeur({ base: `${import.meta.env.BASE_URL}exemples/` });

// The state of the Exemples tab and of the preview, above the layout: a hidden
// panel or tab is unmounted. The index is loaded the first time the tab is shown
// (visible) or an example asked for. demande: what the address asks for
// (exempleAOuvrir).
export function useExemples(visible, demande = null) {
  const [index, setIndex] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [ouverts, setOuverts] = useState(GROUPES_DEFAUT);
  const [choisi, setChoisi] = useState(demande?.id ?? null); // the id of an example
  // The example of the address, until its group is open, then until the list shows it.
  const [aOuvrir, setAOuvrir] = useState(choisi);
  const [aMontrer, setAMontrer] = useState(choisi);
  const [introuvable, setIntrouvable] = useState(Boolean(demande?.introuvable));
  // The last example read: { id, fichiers } or { id, erreur }.
  const [lu, setLu] = useState(null);

  const aCharger = (visible || choisi !== null) && !index && !erreur;
  useEffect(() => {
    if (!aCharger) return undefined;
    let abandonne = false;
    chargeur.index().then(
      (recu) => !abandonne && setIndex(recu),
      (e) => !abandonne && setErreur(e),
    );
    return () => {
      abandonne = true;
    };
  }, [aCharger]);

  // The entry of the index for the example chosen: what the preview shows.
  const exemple = (choisi !== null && index?.exemples.find((e) => e.id === choisi)) || null;
  // An address kept from before the example changed its name.
  if (index && choisi !== null && !exemple) {
    setChoisi(null);
    setIntrouvable(true);
  }
  if (exemple && aOuvrir !== null) {
    setAOuvrir(null);
    if (aOuvrir === exemple.id) setOuverts(ouvrirGroupe(ouverts, exemple.groupe));
  }

  // Another example chosen meanwhile: what comes for the first one is left out.
  const sien = exemple && lu?.id === exemple.id ? lu : null;
  const aLire = exemple && !sien ? exemple.id : null;
  useEffect(() => {
    if (!aLire) return undefined;
    let abandonne = false;
    chargeur.exemple(aLire).then(
      ({ fichiers }) => !abandonne && setLu({ id: aLire, fichiers }),
      (e) => !abandonne && setLu({ id: aLire, erreur: e }),
    );
    return () => {
      abandonne = true;
    };
  }, [aLire]);

  return {
    // For PanneauExemples.
    liste: {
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
      onChoisir(id) {
        setChoisi(id);
        setIntrouvable(false);
        setAMontrer(null);
      },
      aMontrer,
      onMontre: () => setAMontrer(null),
      onReessayer: () => setErreur(null),
    },
    // For Apercu, null when no example is shown. fichiers: null while they load.
    apercu: exemple && {
      exemple,
      groupe: index.groupes.find((g) => g.cle === exemple.groupe)?.nom,
      fichiers: sien?.fichiers ?? null,
      erreur: sien?.erreur ?? null,
      onReessayer: () => setLu(null),
    },
    fermer: () => setChoisi(null),
    introuvable,
    onIntrouvableVu: () => setIntrouvable(false),
  };
}
