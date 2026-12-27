// Turns the messages of the observer of the board (carte.mjs) back into captures, for
// controler() and the decoder of the observed bus, and into values. A capture that is not whole is
// never taken for a good one.
import { decoderSpi, tropRapide } from '../bus/spi.mjs';

// The bits of the duration in the word of a run, after those of its level. The SPI bus has four
// lines: 12 bits of duration, else 14.
const BITS_DUREE = 14;
const BITS_DUREE_SPI = 12;

// The defects the board tells by number.
const DEFAUTS = [null, 'dma', 'reglage'];

// The setting of the SPI, from its register CR1 (the clock of its bus is 64 MHz), or null when
// it is not enabled: closed by the program (CR1 is then 0), or SoftSPI. ouvert: an SPI that is
// set and not enabled yet counts too, the first transfer enables it.
function lireReglage(cr1, ouvert = false) {
  if (!Number.isInteger(cr1) || !(ouvert ? cr1 : cr1 & 0x40)) return null;
  return {
    polarite: (cr1 >> 1) & 1,
    phase: cr1 & 1,
    msb: !(cr1 & 0x80),
    horloge: 32e6 >> ((cr1 >> 3) & 7),
  };
}

// The setting of the bytes of a capture. It is read in CR1 as the capture starts and as it stops.
// The end of the line not seen, the second reading may be long after it: the SPI closed (or
// opened by the line) leaves one reading to trust, two different settings leave none. The first
// reading may be before any transfer of the program; the second one, which follows the line,
// counts only for an SPI that is enabled.
// A line that closes the SPI itself may have set it again: the first reading gives no byte. But when
// no clock is seen and that reading is too fast for the capture, it says why.
function reglageDe({ s, cr1, cr1_debut, f }, suites) {
  const fin = lireReglage(cr1);
  const debut = lireReglage(cr1_debut, true);
  if (!s) {
    if (fin || !debut || !tropRapide(debut, f)) return fin;
    return decoderSpi({ frequence: f, suites }).length ? null : debut;
  }
  if (!debut || !fin) return fin ?? debut;
  return Object.keys(fin).every((cle) => fin[cle] === debut[cle]) ? fin : null;
}

// The runs of a chunk: 2 bytes each, little endian, the level of the lines (SDA, SCL, or
// TX, RX, or that of the Jacdac line alone, or SCK, MISO, MOSI and the selection), then the
// duration.
// false when the chunk cannot be one.
function ajouterMorceau(capture, d) {
  let octets;
  try {
    octets = atob(d);
  } catch {
    return false;
  }
  if (octets.length % 2) return false;
  const { bits } = capture;
  const dureeMax = (1 << bits) - 1;
  for (let i = 0; i < octets.length; i += 2) {
    const mot = octets.charCodeAt(i) | (octets.charCodeAt(i + 1) << 8);
    const niveau = mot >> bits;
    const duree = mot & dureeMax;
    if (!duree) return false;
    capture.points += duree;
    capture.recues += 1;
    const derniere = capture.suites.at(-1);
    if (derniere?.[0] === niveau) {
      // The board cuts a run only at the longest duration: else a level was altered on the way.
      if (capture.precedente !== dureeMax) return false;
      derniere[1] += duree;
    } else capture.suites.push([niveau, duree]);
    capture.precedente = duree;
  }
  return true;
}

// A module of the Jacdac line: its identifier, then the classes of its services, in hexa.
const MODULE = /^([0-9a-f]{16}):((?:[0-9a-f]{8}(?:,[0-9a-f]{8})*)?)$/;

// { [identifier]: classes }, or null when the text cannot be one of the board.
function lireModules(texte) {
  if (typeof texte !== 'string') return null;
  const lus = texte.split(';').map((un) => MODULE.exec(un));
  if (lus.includes(null)) return null;
  return Object.fromEntries(
    lus.map(([, id, classes]) => [
      id,
      classes ? classes.split(',').map((classe) => parseInt(classe, 16)) : [],
    ]),
  );
}

// surCapture({ ligne, passage, capture }), surFin({ passages }), surEtat('pret' | 'memoire'),
// surValeur({ ligne, passage, textes }), surModules({ [identifier]: classes of its services }).
export function creerReleve({
  surCapture,
  surFin,
  surEtat,
  surValeur = () => {},
  surModules = () => {},
}) {
  // The capture whose chunks are coming.
  let courante = null;

  function recevoir(message) {
    const { type } = message;
    if (type === 'pret' || type === 'memoire') surEtat(type);
    else if (type === 'capture') {
      const { ligne, passage, f, n, us } = message;
      const lisible = [ligne, passage, f, n, us].every(Number.isInteger) && f > 0;
      // Only the header of the SPI bus holds CR1.
      const bits = 'cr1' in message ? BITS_DUREE_SPI : BITS_DUREE;
      courante = lisible
        ? { entete: message, bits, suites: [], points: 0, recues: 0, fausse: false }
        : null;
    } else if (type === 'suites' && courante) {
      if (!ajouterMorceau(courante, message.d)) courante.fausse = true;
    } else if (type === 'capture_fin' && courante) {
      const { entete, suites, points, recues, fausse } = courante;
      courante = null;
      const entiere = !fausse && recues === message.k && points === entete.n;
      const connu = Number.isInteger(entete.defaut) && DEFAUTS[entete.defaut] !== undefined;
      surCapture({
        ligne: entete.ligne,
        passage: entete.passage,
        capture: {
          frequence: entete.f,
          points: entete.n,
          duree: entete.us,
          pleine: Boolean(entete.pleine),
          suites,
          // The end of the line was not seen.
          ...(entete.s && { sansFin: true }),
          ...('cr1' in entete && { reglage: reglageDe(entete, suites) }),
          defaut: entiere && connu ? DEFAUTS[entete.defaut] : 'reglage',
        },
      });
    } else if (type === 'valeur') {
      const { ligne, passage, v } = message;
      const lisible =
        [ligne, passage].every(Number.isInteger) &&
        passage > 0 &&
        Array.isArray(v) &&
        v.every((texte) => typeof texte === 'string');
      if (lisible) surValeur({ ligne, passage, textes: v });
    } else if (type === 'modules') {
      const table = lireModules(message.m);
      if (table) surModules(table);
    } else if (type === 'fin') {
      courante = null;
      surFin({ passages: message.passages });
    }
  }

  // A message of the capture under way was lost: it will not be told.
  const perdre = () => (courante = null);

  return { recevoir, perdre };
}
