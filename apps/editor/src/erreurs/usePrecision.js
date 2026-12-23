import { useEffect, useRef, useState } from 'react';
import { chargeurNoms } from '../reference/chargeurs.mjs';
import { leVerificateur } from '../verification/nouveauVerificateur.mjs';
import { preciser, preciserNom } from './explications.mjs';

// The files of the project, or of the example, that is shown and that a link points at; null
// without its file.
export function fichiersDuLien(lien, ...vus) {
  if (!lien) return null;
  for (const vu of vus) {
    if (vu?.id === lien.projet && vu.fichiers.some((f) => f.nom === lien.fichier))
      return vu.fichiers;
  }
  return null;
}

// The explanation made precise by what the editor would show for this error: a promise, or null when
// it has nothing to say of it.
function chercher(explication, fichiers) {
  const { type, nom, lien } = explication;
  const { fichier, ligne } = lien;
  if (nom) {
    return chargeurNoms
      .charger()
      .then((noms) => noms?.deLErreur({ type, nom, ligne }, { fichier, fichiers }) ?? null)
      .then((inconnu) => preciserNom(explication, inconnu))
      .catch(() => explication);
  }
  if (type !== 'SyntaxError' && type !== 'IndentationError') return null;
  const { contenu } = fichiers.find((f) => f.nom === fichier);
  return leVerificateur()
    .verifierApres({ nom: fichier, contenu, fichiers, curseur: null })
    .then((r) => preciser(explication, r?.faute ?? null));
}

// The explanation of an error, made precise by what the editor knows of the program (see
// preciser and preciserNom): the general one at once, the cause when the answer comes. The answer is
// for this explanation only, so a new run, another project or an error cleared never keeps
// it. fichiers: those of fichiersDuLien, as they are now; the request takes them once, not at each key.
export function usePrecision(explication, fichiers) {
  const [reponse, setReponse] = useState(null); // { explication, precisee }
  const derniers = useRef(fichiers);
  useEffect(() => {
    derniers.current = fichiers;
  });
  const demande = fichiers !== null;
  useEffect(() => {
    const recherche = demande ? chercher(explication, derniers.current) : null;
    if (!recherche) return undefined;
    let vivant = true;
    recherche.then((precisee) => {
      if (vivant && precisee !== explication) setReponse({ explication, precisee });
    });
    return () => {
      vivant = false;
    };
  }, [explication, demande]);
  return reponse?.explication === explication ? reponse.precisee : explication;
}
