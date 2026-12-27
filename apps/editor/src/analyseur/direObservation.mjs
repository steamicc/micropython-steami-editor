// What the view says of the observation of a line on the board (observation/observation.mjs).
import { paquets } from '../bus/jacdac.mjs';
import { decrire } from '../bus/phrases.mjs';
import { tropRapide } from '../bus/spi.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { separerFond } from './fond.mjs';

// What else of the Jacdac line is known when the exchange that is looked for is not there.
function nature(echanges) {
  if (echanges.some((e) => e.douteux)) return 'douteux';
  return echanges.some((e) => e.genre === 'evenement') ? 'evenement' : null;
}

// Why the line may have no exchange, when the words of the bus tell that case apart, or null.
function cas({ probleme, enErreur, capture, echanges }, { problemes }) {
  const dit = (nom) => Boolean(problemes[`${probleme}-${nom}`]);
  if (enErreur && dit('erreur')) return 'erreur';
  // Of the SPI bus, whose capture holds its setting.
  const reglage = capture?.reglage;
  if (reglage && tropRapide(reglage, capture.frequence) && dit('rapide')) return 'rapide';
  return nature(echanges);
}

// The registers that the library reads to prepare a module, or that only tell its state: the number
// of its LEDs (0x081, 0x182), the state that every service has (0x103).
const NOMBRES_DE_LED = [0x081, 0x182];
const DE_PREPARATION = [...NOMBRES_DE_LED, 0x103];
const DEMANDE_LES_LED = /\bnum_pixels\s*\(/;

// Whether an exchange has the answer to a reading that the program may have asked for. source: the
// text of the line.
function estLue(echange, source) {
  const { genre, classe, parties } = echange;
  // The service 0 is the module itself.
  if (genre !== 'lecture' || classe === 0 || decrire(echange).etat !== 'normal') return false;
  const [{ commande }] = paquets(parties[0].octets);
  const registre = commande & 0x0fff;
  if (DEMANDE_LES_LED.test(source) && NOMBRES_DE_LED.includes(registre)) return true;
  return !DE_PREPARATION.includes(registre);
}

// How long the line lasted, in whole ms, when the board told it and it is longer than the capture
// (ms), or null. The clock of the board may miss some time, never add any.
function dureeDeLaLigne({ duree, sansFin }, ms) {
  const entiers = Math.floor(duree / 1000);
  return !sansFin && entiers > ms ? entiers : null;
}

// What a capture of the Jacdac line that filled the memory leaves to say, vus being its exchanges
// without the background. A line may hold several requests, far from each other.
function direPleine(etat, vus, ms, mots, source) {
  const { passage, passages, captures, derniere, incomplete, enErreur, capture } = etat;
  const messages = [];
  const lue = vus.some((e) => estLue(e, source));
  // Two passages at most are captured.
  const premier = Math.max(passage, passages, captures, derniere?.passage ?? 0) < 2;
  const duree = mots.duree(ms);
  if (incomplete) {
    const attendue = vus.some((e) => decrire(e).etat === 'personne');
    if (attendue) {
      messages.push(mots.sansReponse(duree));
      if (!premier && !enErreur && !lue) messages.push(mots.observerDeNouveau);
    }
    // After an error, the capture went on over a line that had ended.
    else if (!enErreur || !lue) messages.push(mots.pleine(duree, dureeDeLaLigne(capture, ms)));
  }
  // Another passage would show more only if the reading is not there and no error stops the loop
  // before.
  if (premier && !enErreur && !lue) {
    messages.push(incomplete ? mots.enBoucle : mots.enBoucleSiModule);
  }
  return messages;
}

// { etat (the line that tells what the list is), messages }. etat of observation.mjs, or null.
// mots: TEXTES_BUS, or its serie, jacdac or spi. programme: main.py as it is on screen, where the
// line of etat is the observed one.
export function direObservation(etat, mots = T, programme = '') {
  if (!etat) return { etat: null, messages: [] };
  const { ligne, passage, phase, capture, echanges, probleme } = etat;
  // The background frames of Jacdac are not in the list.
  const { liste } = separerFond({ liste: echanges });
  const source = programme.split('\n')[ligne - 1] ?? '';
  const messages = [];
  const pleine = mots.pleine && (probleme ? probleme === 'vide-debut' : etat.incomplete);
  // The cause first: the rest may be out of view on a narrow screen.
  if (pleine && etat.enErreur) messages.push(mots.enErreur);
  // How long the capture lasted, in ms: its points, not the time until the marks stopped it.
  const ms = capture && (capture.points * 1000) / capture.frequence;
  if (probleme) {
    const { problemes } = mots;
    messages.push((problemes[`${probleme}-${cas(etat, mots)}`] ?? problemes[probleme])(ligne, ms));
  }
  // One of the two is enough.
  if (mots.coupee && echanges.some((e) => e.coupe)) messages.push(mots.coupee);
  else if (mots.incomplete && etat.incomplete) {
    // Of the SPI bus, whose capture is short, it tells how long it lasted.
    const { incomplete } = mots;
    messages.push(typeof incomplete === 'function' ? incomplete(ms) : incomplete);
  }
  if (mots.apresDouteux && echanges.some((e) => e.douteux)) messages.push(mots.apresDouteux);
  if (pleine) messages.push(...direPleine(etat, liste, ms, mots, source));
  if (etat.sansFin && liste.length) messages.push(mots.finNonVue);
  if (etat.memoireApres) messages.push(mots.memoireApres);
  let dit = null;
  if (liste.length) dit = mots.mesure(ligne, passage, liste.length, etat.sansFin);
  else if (phase !== 'finie' && !capture && !probleme) {
    dit = mots.attente(ligne, /\binput\s*\(/.test(programme));
  }
  return { etat: dit, messages };
}
