// The error of a run, explained (explications.mjs), then made precise (precision.mjs), wired to
// React.
import { useEffect, useMemo, useRef, useState } from 'react';
import { chargeurNoms } from '../reference/chargeurs.mjs';
import { leVerificateur } from '../verification/nouveauVerificateur.mjs';
import { erreurExpliquee } from './explications.mjs';
import { creerPrecision, vuDeLErreur } from './precision.mjs';

const preciser = creerPrecision({ chargeurNoms, leVerificateur });

// sortie: { traceback, traceConsole, lancement, simulee }, see erreurExpliquee(). vus: the example
// and the project on screen, each may be missing.
// Gives { erreur, vu, ligne, voirLigne }. erreur: the explanation, or null; its lien is null when
// its file is not on screen (the line can be shown as long as it is, though it may have
// changed since the run). vu: the one of vus that has this file, or null. ligne: { projet,
// fichier, ligne, jeton }, the line to mark, once voirLigne() has asked for it and until the error
// goes; another jeton at each call: the cursor goes back to the line, even if it is the same.
export function useErreur({ traceback, traceConsole, lancement, simulee }, vus) {
  // The general one at once. The rest is for this error only: a new run, another project or an
  // error cleared never keeps it.
  const generale = useMemo(
    () => erreurExpliquee({ traceback, traceConsole, lancement, simulee }),
    [traceback, traceConsole, lancement, simulee],
  );
  const vu = vuDeLErreur(generale, vus);
  const affichee = vu !== null;
  const fichiers = useRef(null);
  useEffect(() => {
    fichiers.current = vu?.fichiers;
  });
  const [reponse, setReponse] = useState(null); // { generale, precise }
  useEffect(() => {
    // The files as they are now: not asked again at each key.
    const recherche = affichee ? preciser(generale, fichiers.current) : null;
    if (!recherche) return undefined;
    let vivant = true;
    recherche.then((precise) => {
      if (vivant && precise !== generale) setReponse({ generale, precise });
    });
    return () => {
      vivant = false;
    };
  }, [generale, affichee]);
  const explication = reponse?.generale === generale ? reponse.precise : generale;
  const erreur = useMemo(
    () => explication && { ...explication, lien: affichee ? explication.lien : null },
    [explication, affichee],
  );
  const [demande, setDemande] = useState(null); // { generale, jeton }
  return {
    erreur,
    vu,
    ligne:
      affichee && demande?.generale === generale
        ? { ...explication.lien, jeton: demande.jeton }
        : null,
    voirLigne: () => setDemande((d) => ({ generale, jeton: (d?.jeton ?? 0) + 1 })),
  };
}
