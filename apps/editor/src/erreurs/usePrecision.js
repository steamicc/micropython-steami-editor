import { useEffect, useMemo, useRef, useState } from 'react';
import { creerVerificateur } from '../verification/verificateur.mjs';
import { preciser } from './explications.mjs';

const creerWorker = () =>
  new Worker(new URL('../verification/verification.worker.mjs', import.meta.url), {
    type: 'module',
  });

// The text of the file that a link points at, in the project or the example that is
// shown, or null.
export function texteDuLien(lien, ...vus) {
  if (!lien) return null;
  for (const vu of vus) {
    if (vu?.id === lien.projet) {
      const fichier = vu.fichiers.find((f) => f.nom === lien.fichier);
      if (fichier) return fichier.contenu;
    }
  }
  return null;
}

// The explanation of a syntax error, made precise by the checker of the editor (see
// preciser): the general one at once, the cause when the answer comes. The answer is for
// this explanation only, so a new run, another project or an error cleared never keeps
// it. The checker is made for the request, and stopped after it. texte: the file of the
// link as it is now, or null; the request takes it once, not at each key.
export function usePrecision(explication, texte) {
  const [reponse, setReponse] = useState(null); // { explication, faute }
  const dernierTexte = useRef(texte);
  useEffect(() => {
    dernierTexte.current = texte;
  });
  const type = explication?.type;
  const demande =
    texte !== null &&
    texte !== undefined &&
    (type === 'SyntaxError' || type === 'IndentationError');
  useEffect(() => {
    if (!demande) return undefined;
    let vivant = true;
    const verificateur = creerVerificateur({
      creerWorker,
      base: new URL(`${import.meta.env.BASE_URL}simulateur/`, window.location.href).href,
    });
    verificateur.verifier(dernierTexte.current, null).then((resultat) => {
      verificateur.arreter();
      if (vivant && resultat?.faute) setReponse({ explication, faute: resultat.faute });
    });
    return () => {
      vivant = false;
      verificateur.arreter();
    };
  }, [explication, demande]);
  return useMemo(
    () =>
      reponse?.explication === explication ? preciser(explication, reponse.faute) : explication,
    [explication, reponse],
  );
}
