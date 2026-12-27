// The explanations of @steamicc/board-connection, and what an error of the simulator adds: a name
// that it does not simulate. Shared by the editor (explications.mjs) and the demo of the wiki
// (demo/Demo.jsx), each with its own sentences.
import { creerExplications, lireErreur } from '@steamicc/board-connection/erreurs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { familleDe, nomNonSimule } from '../simulateur/nonSimules.mjs';
import { TEXTES_SIMULATEUR } from '../textes/simulateur.fr.mjs';

const T = TEXTES_SIMULATEUR.simulateurNonSimule;

// textes: see creerExplications(). Gives { expliquer, erreurExpliquee }, those of the package;
// erreurExpliquee() also takes simulee: the program ran in the simulator, which adds nonSimule,
// the name that it does not simulate, if this is the error.
export function creerExplicationsDuSimulateur(textes) {
  const { expliquer, erreurExpliquee } = creerExplications(textes);

  function absentDuSimulateur(essai) {
    const { type, message, lien } = lireErreur(essai) ?? {};
    const nonSimule = type === 'OSError' ? nomNonSimule(message) : null;
    if (!nonSimule) return null;
    const { fichier, ligne } = lien ?? {};
    const lieu = lien && T.lieu(ligne, fichier === FICHIER_PRINCIPAL ? null : fichier);
    return { titre: T.titre(lieu, familleDe(nonSimule)), conseil: T.conseil, lien, nonSimule };
  }

  return {
    expliquer,
    erreurExpliquee: ({ simulee = false, ...essai }) =>
      (simulee && absentDuSimulateur(essai)) || erreurExpliquee(essai),
  };
}
