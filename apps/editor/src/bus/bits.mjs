// An I2C exchange cut into what the view shows of it: its boxes, and the levels of its two lines
// with the place of each byte and bit. Pure functions, no UI. Levels and suites as in i2c.mjs.
//
// A key of reperes is `partie:rang` for a byte, rang 0 being the address, and `partie:rang:bit`
// for one of its nine bits. A byte goes from the first rise of SCL to the fall after the ninth
// pulse, a bit is the time during which SCL is high.
import { hexa } from './phrases.mjs';

const SCL = 1;
const SDA = 2;

// What the boxes read.
const DEBUT = 'D';
const ARRET = 'A';
const SENS = { ecriture: 'É', lecture: 'L' };
const FIN = 'fin';

// The margin around a measured exchange, as a part of its duration.
const MARGE = 0.05;

// The eight bits, the first one the heaviest, then the acknowledge: 0 when given.
const bitsDe = (octet, accuse) => [
  ...Array.from({ length: 8 }, (_, i) => (octet >> (7 - i)) & 1),
  accuse ? 0 : 1,
];

// [{ genre: 'debut' | 'adresse' | 'octet' | 'arret', texte, bits?: number[9], partie, rang }]
// rang is that of the byte in its part; -1 for its start, after the last byte for the stop.
// Nothing for a doubtful exchange, whose bytes are not shown, nor for a scan.
export function cases({ parties, coupe, douteux, balayage }) {
  if (douteux || balayage) return [];
  const liste = [];
  const debut = (partie) => ({ genre: 'debut', texte: DEBUT, partie, rang: -1 });
  parties.forEach(({ adresse, sens, octets, accuses }, partie) => {
    liste.push(debut(partie), {
      genre: 'adresse',
      texte: `${hexa(adresse)} ${SENS[sens]}`,
      bits: bitsDe(adresse * 2 + (sens === 'lecture' ? 1 : 0), accuses[0]),
      partie,
      rang: 0,
    });
    octets.forEach((octet, i) => {
      // The board does not acknowledge the last byte that it reads.
      const fin = sens === 'lecture' && i === octets.length - 1 && !accuses[i + 1];
      liste.push({
        genre: 'octet',
        texte: fin ? `${hexa(octet)} ${FIN}` : hexa(octet),
        bits: bitsDe(octet, accuses[i + 1]),
        partie,
        rang: i + 1,
      });
    });
  });
  // Cut before a whole address: its start is all that was seen.
  if (!parties.length) liste.push(debut(0));
  else if (!coupe) {
    const partie = parties.length - 1;
    liste.push({ genre: 'arret', texte: ARRET, partie, rang: parties[partie].octets.length + 1 });
  }
  return liste;
}

// { suites, reperes }: a regular drawing of the exchange, without any time.
export function schema(echange) {
  const liste = cases(echange);
  const suites = [];
  const reperes = {};
  let point = 0;
  const poser = (niveau, n) => {
    if (suites.at(-1)?.[0] === niveau) suites.at(-1)[1] += n;
    else suites.push([niveau, n]);
    point += n;
  };

  for (const { genre, bits, partie, rang } of liste) {
    if (genre === 'debut') {
      // The bus at rest, or both lines brought back up for a repeated start.
      if (partie) poser(SDA, 2);
      poser(SCL | SDA, 4);
      poser(SCL, 4);
      poser(0, 2);
    } else if (genre === 'arret') {
      poser(0, 2);
      poser(SCL, 4);
      poser(SCL | SDA, 4);
    } else {
      const cle = `${partie}:${rang}`;
      bits.forEach((bit, i) => {
        const sda = bit ? SDA : 0;
        // SDA changes while SCL is low only.
        poser(sda, 2);
        reperes[`${cle}:${i}`] = [point, point + 4];
        poser(SCL | sda, 4);
        poser(sda, 2);
      });
      reperes[cle] = [reperes[`${cle}:0`][0], reperes[`${cle}:8`][1]];
    }
  }
  return { suites, reperes };
}

// The runs of a capture between two of its points.
function decouper(suites, de, a) {
  const morceaux = [];
  let point = 0;
  for (const [niveau, n] of suites) {
    const long = Math.min(point + n, a) - Math.max(point, de);
    if (long > 0) morceaux.push([niveau, long]);
    point += n;
  }
  return morceaux;
}

// How many points, taken from the first of these runs and up to marge, have the bus at rest:
// beyond, another exchange is on it.
function auRepos(suites, marge) {
  let points = 0;
  for (const [niveau, n] of suites) {
    if (niveau !== (SCL | SDA) || points >= marge) break;
    points += n;
  }
  return Math.min(points, marge);
}

// Where each bit of a byte reads in the signal: the nine times that SCL is high from de to a.
function impulsions(suites, de, a) {
  const hautes = [];
  let point = de;
  let haute = false;
  for (const [niveau, n] of decouper(suites, de, a)) {
    if (niveau & SCL) {
      if (haute) hautes.at(-1)[1] += n;
      else hautes.push([point, point + n]);
    }
    haute = Boolean(niveau & SCL);
    point += n;
  }
  return hautes;
}

// { suites, reperes, duree }: what was measured of an exchange that decoderI2c found in this
// capture, with a margin on each side; duree in µs, that of what is given. null without times.
export function fenetre(capture, echange) {
  if (echange.debut === undefined) return null;
  const enPoints = (us) => Math.round((us * capture.frequence) / 1e6);
  const [debut, fin] = [enPoints(echange.debut), enPoints(echange.fin)];
  const total = capture.suites.reduce((somme, [, n]) => somme + n, 0);
  const marge = Math.round((fin - debut) * MARGE);
  const avant = auRepos(decouper(capture.suites, 0, debut).reverse(), marge);
  const apres = auRepos(decouper(capture.suites, fin, total), marge);
  const de = debut - avant;
  const a = fin + apres;

  const reperes = {};
  for (const { bits, partie, rang } of cases(echange)) {
    if (!bits) continue;
    const [montee, descente] = echange.parties[partie].reperes[rang].map(enPoints);
    const cle = `${partie}:${rang}`;
    reperes[cle] = [montee - de, descente - de];
    impulsions(capture.suites, montee, descente).forEach(([d, f], i) => {
      reperes[`${cle}:${i}`] = [d - de, f - de];
    });
  }
  return {
    suites: decouper(capture.suites, de, a),
    reperes,
    duree: ((a - de) * 1e6) / capture.frequence,
  };
}
