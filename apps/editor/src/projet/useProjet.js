// React hook over the project controller (controleur.mjs): it only plugs the
// state and the page events in.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { creerControleur } from './controleur.mjs';
import { lireLienDeAdresse } from './partage.mjs';

export { DELAI_ENREGISTREMENT } from './controleur.mjs';

// The share link of the address is read once, before anything else: it is
// removed from the address at once, so it is kept for a second start.
let lienDepart;
function lienAuDemarrage() {
  if (lienDepart === undefined) lienDepart = lireLienDeAdresse();
  return lienDepart;
}

export function useProjet() {
  const [controleur] = useState(() =>
    creerControleur({
      suffixeCopie: TEXTES.suffixeCopie,
      suffixeRecupere: TEXTES.suffixeRecupere,
    }),
  );
  const [erreurLien, setErreurLien] = useState(null);
  // The names a readable link brought and the editor left out (boot.py).
  const [ignoresLien, setIgnoresLien] = useState([]);
  const { projet, lectureSeule, etatEnregistrement, nonEnregistre, info } = useSyncExternalStore(
    controleur.abonner,
    controleur.getEtat,
  );

  useEffect(() => {
    // A readable link opens a new project; an unreadable one is told, and the
    // last project opens as usual.
    const lien = lienAuDemarrage();
    controleur.demarrer({ lien: lien.then((r) => r?.projet ?? null) });
    lien.then((r) => {
      if (r?.erreur) setErreurLien(r.erreur);
      if (r?.ignores?.length) setIgnoresLien(r.ignores);
    });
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
    // The tab must not close on unsaved work (nothing is asked when nothing was typed).
    if (!nonEnregistre) return undefined;
    const confirmer = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', confirmer);
    return () => window.removeEventListener('beforeunload', confirmer);
  }, [nonEnregistre]);

  return {
    projet,
    lectureSeule,
    etatEnregistrement,
    nonEnregistre,
    erreurLien,
    ignoresLien,
    info,
    modifierFichier: controleur.modifierFichier,
    ajouterFichier: controleur.ajouterFichier,
    renommerFichier: controleur.renommerFichier,
    supprimerFichier: controleur.supprimerFichier,
    renommerProjet: controleur.renommerProjet,
    ouvrirProjet: controleur.ouvrirProjet,
    creerEtOuvrir: controleur.creerEtOuvrir,
    listerProjets: controleur.listerProjets,
    supprimerProjet: controleur.supprimerProjet,
    recharger: controleur.recharger,
    garderCopie: controleur.garderCopie,
  };
}
