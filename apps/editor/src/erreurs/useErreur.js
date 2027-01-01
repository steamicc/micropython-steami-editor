// The error of a run, explained (explications.mjs), then made precise (precision.mjs), wired to
// React.
import { useEffect, useMemo, useRef, useState } from 'react';
import { chargeurNoms } from '../reference/chargeurs.mjs';
import { leVerificateur } from '../verification/nouveauVerificateur.mjs';
import { erreurExpliquee } from './explications.mjs';
import { creerPrecision, recalerLien, vuDeLErreur } from './precision.mjs';

const preciser = creerPrecision({ chargeurNoms, leVerificateur });

// sortie: { traceback, traceConsole, lancement, simulee }, see erreurExpliquee(). vus: the example
// and the project on screen, each may be missing.
// Gives { erreur, vu, ligne, voirLigne }. erreur: the explanation, or null; its lien is realigned
// from lancement.sources onto the current file, or null when its file is not on screen or has
// changed ambiguously (in which case erreur.fichierModifie names that file). vu: the one of vus
// that has this file, or null. ligne: { projet, fichier, ligne, jeton }, the line to mark, once
// voirLigne() has asked for it and until the error goes or the line can no longer be located;
// another jeton at each call: the cursor goes back to the line, even if it is the same.
export function useErreur({ traceback, traceConsole, lancement, simulee }, vus) {
  // The general one at once. The rest is for this error only: a new run, another project or an
  // error cleared never keeps it.
  const generale = useMemo(
    () => erreurExpliquee({ traceback, traceConsole, lancement, simulee }),
    [traceback, traceConsole, lancement, simulee],
  );
  const vu = vuDeLErreur(generale, vus);
  const affichee = vu !== null;
  const sourcesExecutees = lancement?.sources ?? null;
  const fichiers = useRef(null);
  useEffect(() => {
    fichiers.current = vu?.fichiers;
  });
  const [reponse, setReponse] = useState(null); // { generale, precise }
  useEffect(() => {
    // Analyze the executed revision when known, else the files as they are now: never re-run at
    // each key.
    const source = sourcesExecutees ?? fichiers.current;
    const recherche = affichee && source ? preciser(generale, source) : null;
    if (!recherche) return undefined;
    let vivant = true;
    recherche.then((precise) => {
      if (vivant && precise !== generale) setReponse({ generale, precise });
    });
    return () => {
      vivant = false;
    };
  }, [generale, affichee, sourcesExecutees]);
  const explication = reponse?.generale === generale ? reponse.precise : generale;
  const fichiersVus = vu?.fichiers ?? null;
  const lienExplication = explication?.lien ?? null;
  const recalage = useMemo(
    () => (affichee ? recalerLien(lienExplication, sourcesExecutees, fichiersVus) : null),
    [affichee, lienExplication, sourcesExecutees, fichiersVus],
  );
  const lienRecale = useMemo(
    () =>
      affichee && lienExplication && recalage?.ligne !== null
        ? { ...lienExplication, ligne: recalage.ligne }
        : null,
    [affichee, lienExplication, recalage],
  );
  const fichierModifie =
    affichee && lienExplication && recalage?.ligne === null ? lienExplication.fichier : null;
  const erreur = useMemo(
    () =>
      explication && {
        ...explication,
        lien: lienRecale,
        fichierModifie,
      },
    [explication, lienRecale, fichierModifie],
  );
  const [demande, setDemande] = useState(null); // { generale, jeton }
  return {
    erreur,
    vu,
    ligne:
      lienRecale && demande?.generale === generale ? { ...lienRecale, jeton: demande.jeton } : null,
    voirLigne: () => setDemande((d) => ({ generale, jeton: (d?.jeton ?? 0) + 1 })),
  };
}
