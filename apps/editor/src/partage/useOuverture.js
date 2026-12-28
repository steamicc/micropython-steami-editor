// React side of the opening of a share link in an editor already there: the short one
// (ouverture.mjs), with the message shown under the header, and the long one. The long
// link the tab starts with is for useProjet.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { avisOuverture, creerOuverture } from './ouverture.mjs';
import { creerClient } from '@steamicc/partage/service';

const client = __PARTAGE__ ? creerClient({ adresse: __PARTAGE__.adresse }) : null;

// adresse: the one of adresse.mjs. pret: a project is on screen, so that another one can be opened. changement:
// the one of changement.mjs. onAvis: shows a message (null: none).
export function useOuverture({ adresse, pret, changement, onAvis }) {
  const [ouverture] = useState(() => creerOuverture({ client }));
  const etat = useSyncExternalStore(ouverture.abonner, ouverture.getEtat);

  useEffect(() => {
    const suivre = () => {
      // The message of something older must not hide the one of this link.
      if (ouverture.suivre()) onAvis(null);
    };
    suivre();
    const partir = adresse.abonner(suivre);
    return () => {
      partir();
      ouverture.arreter();
    };
  }, [adresse, ouverture, onAvis]);

  // The long link: pasted in the address bar, here or on « Préparer les cartes ». It
  // waits in the address until a project is on screen, then opens a new one.
  useEffect(() => {
    if (!pret) return undefined;
    async function ouvrirLong() {
      const lien = await adresse.prendreLien();
      if (!lien) return;
      if (lien.erreur) {
        onAvis({ texte: lien.erreur, erreur: true });
        return;
      }
      changement.creer(lien.projet, {
        apres() {
          if (lien.ignores.length)
            onAvis({ texte: TEXTES.lienIgnores(lien.ignores), persistant: true });
        },
        // The fragment is already gone from the address: say so, do not lose the link silently.
        siOccupe: () => onAvis({ texte: TEXTES.lienNonOuvert, erreur: true }),
        siAnnule: () => onAvis({ texte: TEXTES.lienAnnule }),
      });
    }
    ouvrirLong();
    return adresse.abonner(ouvrirLong);
  }, [adresse, pret, changement, onAvis]);

  useEffect(() => {
    if (!pret || etat?.phase !== 'lue') return;
    const { ignores } = etat;
    ouverture.ouvrir((projet, { signal, reussi, annule, echoue }) => {
      const apres = () => {
        if (reussi() && ignores.length)
          onAvis({ texte: TEXTES.lienIgnores(ignores), persistant: true });
      };
      changement.creer(projet, { apres, signal, siAnnule: annule, siEchec: echoue });
    });
  }, [ouverture, etat, pret, changement, onAvis]);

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
