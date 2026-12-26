// Étape de confirmation avant un téléversement (EssayerExemple) ou un essai
// (EssayerMicroPython) qui modifie la carte de façon durable. Les textes et les
// réponses sont ceux des deux composants ; le déroulé de MicroPython, qui
// passe par sa session (deroulement.mjs), n'utilise que les libellés.

export const TITRE_CONFIRMATION = 'Ce programme modifie la carte de façon durable.';

// [réponse, libellé] : le premier bouton est l'action, le second l'abandon.
export const LIBELLES_CONFIRMATION = Object.freeze([
  Object.freeze(['oui', 'Lancer quand même']),
  Object.freeze(['non', 'Annuler']),
]);

export const ETAPE_PRET = 'pret';
export const ETAPE_CONFIRMATION = 'confirmation';

// Clic sur « Téléverser » : sans texte de confirmation, le téléversement part ;
// avec, la question s'ouvre et rien ne part.
export function clicTeleverser(confirmation) {
  if (!confirmation) return { etape: ETAPE_PRET, televerser: true };
  return { etape: ETAPE_CONFIRMATION, televerser: false };
}

// Réponse à la question : seul 'oui' téléverse ; toute autre valeur vaut
// « Annuler ». Dans les deux cas la question se ferme (état prêt).
export function reponseConfirmation(reponse) {
  return { etape: ETAPE_PRET, televerser: reponse === 'oui' };
}

// Suite d'une réponse compte tenu de l'état de la carte (libre : connectée et
// non occupée). Le téléversement ne part que sur « Lancer quand même » avec une
// carte libre. Sinon rien ne démarre, donc aucun changement d'état ne rendra le
// focus : focaliserBouton demande de le remettre tout de suite sur
// « Téléverser », sans drapeau qui resterait levé.
export function suiteReponse(reponse, libre) {
  const { etape, televerser } = reponseConfirmation(reponse);
  const part = televerser && Boolean(libre);
  return { etape, televerser: part, focaliserBouton: !part };
}
