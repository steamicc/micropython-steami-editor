// React side of the opening of a short link (ouverture.mjs): the events of the
// page, and the message shown under the header.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { avisOuverture, creerOuverture } from './ouverture.mjs';
import { creerClient } from './service.mjs';

const client = __PARTAGE__ ? creerClient({ adresse: __PARTAGE__.adresse }) : null;

// pret: a project is on screen, so that another one can be opened. actionsProjet:
// the ref of ActionsProjet. onAvis: shows a message (null: none).
export function useOuverture({ pret, actionsProjet, onAvis }) {
  const [ouverture] = useState(() => creerOuverture({ client }));
  const etat = useSyncExternalStore(ouverture.abonner, ouverture.getEtat);

  useEffect(() => {
    const suivre = () => {
      // The message of something older must not hide the one of this link.
      if (ouverture.suivre()) onAvis(null);
    };
    suivre();
    window.addEventListener('hashchange', suivre);
    return () => {
      window.removeEventListener('hashchange', suivre);
      ouverture.arreter();
    };
  }, [ouverture, onAvis]);

  useEffect(() => {
    if (!pret || etat?.phase !== 'lue') return;
    const { ignores } = etat;
    ouverture.ouvrir((projet, { signal, reussi, annule, echoue }) => {
      const apres = () => {
        if (reussi() && ignores.length)
          onAvis({ texte: TEXTES.lienIgnores(ignores), persistant: true });
      };
      actionsProjet.current.ouvrir(projet, apres, { signal, siAnnule: annule, siEchec: echoue });
    });
  }, [ouverture, etat, pret, actionsProjet, onAvis]);

  const vu = avisOuverture(etat);
  const enErreur = etat?.phase === 'erreur';
  return {
    // For Avis.jsx, or null.
    avis: vu && {
      texte: vu.texte,
      erreur: vu.erreur,
      persistant: true,
      annonceAilleurs: client !== null,
      libelleFermer: vu.annulable ? TEXTES.annuler : enErreur ? TEXTES.fermer : null,
    },
    // Only when another try can help.
    reessayer: vu?.reessayer ? ouverture.reessayer : null,
    // For a live region that is always there, or null when no copy is ever read.
    // An error is an alert of its own.
    annonce: client && (vu && !vu.erreur ? vu.texte : ''),
    fermer: vu?.annulable ? ouverture.annuler : ouverture.fermer,
    // Its buttons come and go with it.
    phase: etat?.phase ?? null,
  };
}
