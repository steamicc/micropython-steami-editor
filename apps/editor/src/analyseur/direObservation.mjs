// What the view says of the observation of a line on the board (observation/observation.mjs).
import { decrire } from '../bus/phrases.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { separerFond } from './fond.mjs';

// What else of the Jacdac line is known when the exchange that is looked for is not there.
function nature(echanges) {
  if (echanges.some((e) => e.douteux)) return 'douteux';
  return echanges.some((e) => e.genre === 'evenement') ? 'evenement' : null;
}

// What a capture of the Jacdac line that filled the memory leaves to say, vus being its exchanges
// without the background. A line may hold several requests, far from each other.
function direPleine({ passage, passages, derniere, incomplete }, vus, ms, mots) {
  const messages = [];
  const duree = mots.duree(ms);
  if (incomplete) {
    const attendue = vus.some((e) => decrire(e).etat === 'personne');
    messages.push(attendue ? mots.sansReponse(duree) : mots.pleine(duree));
  }
  // Two passages at most are captured.
  if (Math.max(passage, passages, derniere?.passage ?? 0) < 2) messages.push(mots.enBoucle);
  return messages;
}

// { etat (the line that tells what the list is), messages }. etat of observation.mjs, or null.
// mots: TEXTES_BUS, or its serie or jacdac.
export function direObservation(etat, mots = T) {
  if (!etat) return { etat: null, messages: [] };
  const { ligne, passage, phase, capture, echanges, probleme } = etat;
  // The background frames of Jacdac are not in the list.
  const { liste } = separerFond({ liste: echanges });
  const messages = [];
  // How long the capture lasted, in ms: its points, not the time until the marks stopped it.
  const ms = capture && (capture.points * 1000) / capture.frequence;
  if (probleme) {
    const { problemes } = mots;
    messages.push((problemes[`${probleme}-${nature(echanges)}`] ?? problemes[probleme])(ligne, ms));
  }
  // One of the two is enough.
  if (mots.coupee && echanges.some((e) => e.coupe)) messages.push(mots.coupee);
  else if (mots.incomplete && etat.incomplete) messages.push(mots.incomplete);
  if (mots.apresDouteux && echanges.some((e) => e.douteux)) messages.push(mots.apresDouteux);
  if (mots.pleine && (probleme ? probleme === 'vide-debut' : etat.incomplete)) {
    messages.push(...direPleine(etat, liste, ms, mots));
  }
  if (etat.sansFin && liste.length) messages.push(mots.finNonVue);
  if (etat.memoireApres) messages.push(mots.memoireApres);
  let dit = null;
  if (liste.length) dit = mots.mesure(ligne, passage, liste.length, etat.sansFin);
  else if (phase !== 'finie' && !capture && !probleme) dit = mots.attente(ligne);
  return { etat: dit, messages };
}
