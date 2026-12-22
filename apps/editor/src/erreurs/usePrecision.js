import { useEffect, useMemo, useRef, useState } from 'react';
import { chercherNomDuProgramme } from '../reference/chargeurs.mjs';
import { leVerificateur } from '../verification/nouveauVerificateur.mjs';
import { preciser } from './explications.mjs';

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

const GENRES = { NameError: 'nom', AttributeError: 'membre', ImportError: 'import' };

// What the editor would show for this error: the promise of a mistake or null; or null when it
// has nothing to say of it.
function chercher({ type, nom, lien }, fichiers) {
  const { fichier, ligne } = lien;
  const genre = GENRES[type];
  if (genre && nom) {
    return chercherNomDuProgramme({ fichiers, fichier, nom, genre, ligne });
  }
  if (type !== 'SyntaxError' && type !== 'IndentationError') return null;
  const { contenu } = fichiers.find((f) => f.nom === fichier);
  return leVerificateur()
    .verifierApres({ nom: fichier, contenu, fichiers, curseur: null })
    .then((r) => r?.faute ?? null);
}

// The explanation of an error, made precise by what the editor knows of the program (see
// preciser): the general one at once, the cause when the answer comes. The answer is for
// this explanation only, so a new run, another project or an error cleared never keeps
// it. fichiers: those of fichiersDuLien, as they are now; the request takes them once, not at each key.
export function usePrecision(explication, fichiers) {
  const [reponse, setReponse] = useState(null); // { explication, faute }
  const derniers = useRef(fichiers);
  useEffect(() => {
    derniers.current = fichiers;
  });
  const demande = fichiers !== null;
  useEffect(() => {
    const recherche = demande ? chercher(explication, derniers.current) : null;
    if (!recherche) return undefined;
    let vivant = true;
    recherche.then((faute) => {
      if (vivant && faute) setReponse({ explication, faute });
    });
    return () => {
      vivant = false;
    };
  }, [explication, demande]);
  return useMemo(
    () =>
      reponse?.explication === explication ? preciser(explication, reponse.faute) : explication,
    [explication, reponse],
  );
}
