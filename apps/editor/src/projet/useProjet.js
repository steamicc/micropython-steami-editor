// React hook over the project controller (controleur.mjs): it only plugs the
// state and the page events in.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { creerControleur } from './controleur.mjs';

export { DELAI_ENREGISTREMENT } from './controleur.mjs';

// The tab must not close on unsaved work.
const A_PROTEGER = new Set(['enAttente', 'erreur', 'conflit']);

export function useProjet() {
  const [controleur] = useState(() => creerControleur({ suffixeCopie: TEXTES.suffixeCopie }));
  const { projet, lectureSeule, etatEnregistrement } = useSyncExternalStore(
    controleur.abonner,
    controleur.getEtat,
  );

  useEffect(() => {
    controleur.demarrer();
    return () => {
      controleur.arreter();
    };
  }, [controleur]);

  useEffect(() => {
    const partir = () => controleur.surDepart();
    const siCache = () => {
      if (document.visibilityState === 'hidden') controleur.surCache();
    };
    // A page restored from the back-forward cache has lost its lock: reload it.
    const revenir = (e) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pagehide', partir);
    window.addEventListener('pageshow', revenir);
    document.addEventListener('visibilitychange', siCache);
    return () => {
      window.removeEventListener('pagehide', partir);
      window.removeEventListener('pageshow', revenir);
      document.removeEventListener('visibilitychange', siCache);
    };
  }, [controleur]);

  useEffect(() => {
    if (!A_PROTEGER.has(etatEnregistrement)) return undefined;
    const confirmer = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', confirmer);
    return () => window.removeEventListener('beforeunload', confirmer);
  }, [etatEnregistrement]);

  return {
    projet,
    lectureSeule,
    etatEnregistrement,
    modifierFichier: controleur.modifierFichier,
    ajouterFichier: controleur.ajouterFichier,
    renommerFichier: controleur.renommerFichier,
    supprimerFichier: controleur.supprimerFichier,
    renommerProjet: controleur.renommerProjet,
    ouvrirProjet: controleur.ouvrirProjet,
    recharger: controleur.recharger,
    garderCopie: controleur.garderCopie,
  };
}
