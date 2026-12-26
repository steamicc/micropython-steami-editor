// Choix automatique de la sonde de l'écouteur : que faire quand la sonde
// MicroPython échoue, texte de l'encart de confirmation, pastille et filtre.
// Logique pure, testée sans navigateur (choix.test.mjs).

import { statutCarte } from '@steamicc/board-connection/carte-logique';
import { VERSION_MIN_FIRMWARE } from './logique.mjs';
import { ErreurSansMicroPython, ID_ECOUTEUR } from './sonde.mjs';

export const RAISONS = Object.freeze({
  SANS_MICROPYTHON: 'sans-micropython',
  FIRMWARE_ANCIEN: 'firmware-ancien',
});

// Échec de la sonde MicroPython : sans MicroPython sur la carte, proposer la
// sonde Arduino ; toute autre erreur (connexion annulée, carte occupée) reste
// un simple message.
export function issueEchecMicroPython(erreur) {
  if (erreur instanceof ErreurSansMicroPython) {
    return { issue: 'proposer-arduino', raison: RAISONS.SANS_MICROPYTHON };
  }
  return { issue: 'erreur', message: erreur?.message || 'Impossible de démarrer l’écoute.' };
}

const AVERTISSEMENT_EFFACEMENT =
  "L'installation efface MicroPython de la carte : il faudra le réinstaller ensuite pour les activités en MicroPython et en blocs.";

export function texteConfirmationArduino(raison) {
  if (raison === RAISONS.FIRMWARE_ANCIEN) {
    return `Le firmware MicroPython de cette carte est plus ancien que la version ${VERSION_MIN_FIRMWARE}. Il est possible de le mettre à jour, ou d'installer la sonde d'écoute Arduino, qui remplace le programme actuel. ${AVERTISSEMENT_EFFACEMENT}`;
  }
  return `MicroPython ne répond pas sur cette carte. Installer la sonde d'écoute Arduino remplace le programme actuel. ${AVERTISSEMENT_EFFACEMENT}`;
}

// [réponse, libellé] : forme attendue par Encart (EssayerExemple), l'action
// d'abord, l'abandon ensuite.
export const BOUTONS_CONFIRMATION = Object.freeze([
  Object.freeze(['installer', 'Installer la sonde']),
  Object.freeze(['annuler', 'Annuler']),
]);

// Réponse de l'encart : seule « installer » lance la sonde Arduino ; sinon la
// carte reste connectée, rien n'est installé et l'écouteur revient à l'état prêt.
export function suiteConfirmation(reponse) {
  return reponse === 'installer' ? 'installer-arduino' : 'pret';
}

// Libellé de la pastille pendant l'écoute ; sinon undefined (EtatCarte prend
// alors le libellé commun du statut).
export function libellePastille({ ecoute, nomSonde }) {
  if (!ecoute) return undefined;
  return nomSonde ? `écoute en cours (${nomSonde})` : 'écoute en cours';
}

// Statut de la pastille (EtatCarte) : « programme » (vert) dès qu'une écoute
// est active, quelle que soit la sonde. La sonde MicroPython tourne dans le
// REPL et ne passe jamais par programmeActif. Hors écoute, une sonde Arduino
// restée sur la carte ne compte pas : la carte est seulement connectée.
export function statutPastille(etatCarte, sourceActive) {
  const statut = statutCarte({ ...etatCarte, programmeActif: null }, ID_ECOUTEUR);
  return sourceActive && statut === 'connectee' ? 'programme' : statut;
}

// Numéros de groupe de la liste déroulante : ceux déjà entendus, plus le
// groupe sélectionné même s'il n'émet plus. « tous » est ajouté par l'interface.
export function optionsFiltre(messages, filtreActuel) {
  const groupes = new Set(messages.map((m) => m.groupe));
  if (typeof filtreActuel === 'number') groupes.add(filtreActuel);
  return [...groupes].sort((a, b) => a - b);
}

// « Écouter » après l'arrêt de la sonde Arduino : elle tourne encore sur la
// carte, inutile de repasser par MicroPython, l'encart et un nouveau flash.
export function peutReprendreArduino(etatCarte, derniereSonde) {
  return (
    derniereSonde === 'usb-arduino' &&
    Boolean(etatCarte.connectee) &&
    etatCarte.programmeActif === ID_ECOUTEUR
  );
}
