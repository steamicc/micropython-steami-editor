// React hook that owns the current project: loads the latest one (or creates
// it), saves it in the browser, and holds the lock between tabs.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ajouterFichier as ajouter,
  modifierFichier as modifier,
  nouveauProjet,
  renommerFichier as renommer,
  renommerProjet as renommerLeProjet,
  supprimerFichier as supprimer,
} from './projet.mjs';
import { ouvrirStockage } from './stockage.mjs';
import { creerVerrou } from './verrou.mjs';

export const DELAI_ENREGISTREMENT = 800;

// 'chargement' | 'enAttente' | 'enregistre' | 'erreur'
export function useProjet() {
  const [projet, setProjet] = useState(null);
  const [lectureSeule, setLectureSeule] = useState(false);
  const [etatEnregistrement, setEtat] = useState('chargement');

  const courant = useRef(null); // latest project, also between two renders
  const stockage = useRef(null);
  const lectureSeuleRef = useRef(false);
  const minuteur = useRef(null);
  const persistanceDemandee = useRef(false);

  const enregistrerMaintenant = useCallback(async () => {
    clearTimeout(minuteur.current);
    minuteur.current = null;
    if (lectureSeuleRef.current || !stockage.current || !courant.current) return;
    try {
      await stockage.current.enregistrer(courant.current);
      if (!persistanceDemandee.current) {
        persistanceDemandee.current = true;
        // Ask the browser not to evict the data; a refusal changes nothing.
        globalThis.navigator?.storage?.persist?.()?.catch?.(() => {});
      }
      setEtat(minuteur.current ? 'enAttente' : 'enregistre');
    } catch {
      setEtat('erreur');
    }
  }, []);

  // Applies a pure change. Typing is saved 800 ms after the last key; any other
  // change (name, files) at once.
  const appliquer = useCallback(
    (fonction, { immediat = true } = {}) => {
      if (lectureSeuleRef.current || !courant.current) return;
      const suivant = fonction(courant.current);
      if (suivant === courant.current) return;
      courant.current = suivant;
      setProjet(suivant);
      clearTimeout(minuteur.current);
      if (immediat) {
        enregistrerMaintenant();
      } else {
        setEtat('enAttente');
        minuteur.current = setTimeout(enregistrerMaintenant, DELAI_ENREGISTREMENT);
      }
    },
    [enregistrerMaintenant],
  );

  // Load the latest project, or create the first one.
  useEffect(() => {
    let annule = false;
    (async () => {
      let depart;
      try {
        const base = await ouvrirStockage();
        if (annule) return;
        stockage.current = base;
        const liste = await base.lister();
        if (annule) return;
        depart = liste.length > 0 ? await base.lire(liste[0].id) : undefined;
        if (annule) return;
        if (!depart) {
          depart = nouveauProjet();
          courant.current = depart;
          await enregistrerMaintenant();
          if (annule) return;
        } else {
          courant.current = depart;
          setEtat('enregistre');
        }
      } catch {
        // IndexedDB refused (private mode, quota): work in memory.
        if (annule) return;
        depart = courant.current ?? nouveauProjet();
        courant.current = depart;
        setEtat('erreur');
      }
      setProjet(depart);
    })();
    return () => {
      annule = true;
    };
  }, [enregistrerMaintenant]);

  // Lock between tabs, for the project held by this one.
  const projetId = projet?.id;
  useEffect(() => {
    if (!projetId) return undefined;
    let actif = true;
    const verrou = creerVerrou({
      projetId,
      async surChangement(seule) {
        if (!actif) return;
        if (seule) {
          lectureSeuleRef.current = true;
          clearTimeout(minuteur.current);
          minuteur.current = null;
          setLectureSeule(true);
          return;
        }
        if (lectureSeuleRef.current) {
          // The other tab left: take what it saved before allowing edits.
          try {
            const frais = await stockage.current?.lire(projetId);
            if (!actif) return;
            if (frais) {
              courant.current = frais;
              setProjet(frais);
            }
          } catch {
            // Keep the copy we have.
          }
        }
        lectureSeuleRef.current = false;
        setLectureSeule(false);
      },
    });
    // Leaving the page (close, reload) frees the project at once; a page
    // restored from the back-forward cache has lost its lock: reload it.
    const partir = () => verrou.fermer();
    const revenir = (e) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pagehide', partir);
    window.addEventListener('pageshow', revenir);
    return () => {
      actif = false;
      window.removeEventListener('pagehide', partir);
      window.removeEventListener('pageshow', revenir);
      verrou.fermer();
    };
  }, [projetId]);

  // Do not lose the last keys when the page goes away.
  useEffect(() => {
    const vider = () => {
      if (minuteur.current) enregistrerMaintenant();
    };
    const siCache = () => {
      if (document.visibilityState === 'hidden') vider();
    };
    window.addEventListener('pagehide', vider);
    document.addEventListener('visibilitychange', siCache);
    return () => {
      window.removeEventListener('pagehide', vider);
      document.removeEventListener('visibilitychange', siCache);
      clearTimeout(minuteur.current);
    };
  }, [enregistrerMaintenant]);

  return {
    projet,
    lectureSeule,
    etatEnregistrement,
    modifierFichier: (nom, contenu) =>
      appliquer((p) => modifier(p, nom, contenu), { immediat: false }),
    ajouterFichier: (nom) => appliquer((p) => ajouter(p, nom)),
    renommerFichier: (ancien, nouveau) => appliquer((p) => renommer(p, ancien, nouveau)),
    supprimerFichier: (nom) => appliquer((p) => supprimer(p, nom)),
    renommerProjet: (nom) => appliquer((p) => renommerLeProjet(p, nom)),
  };
}
