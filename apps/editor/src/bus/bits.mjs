// An I2C exchange cut into what the view shows of it: its boxes, and the levels of its two lines
// with the place of each byte and bit. Pure functions, no UI. Levels and suites as in i2c.mjs.
// Of a serial message (serie.mjs), only the boxes.
//
// A key of reperes is `partie:rang` for a byte, rang 0 being the address, and `partie:rang:bit`
// for one of its nine bits. A byte goes from the first rise of SCL to the fall after the ninth
// pulse, a bit is the time during which SCL is high.
import { TEXTES_BUS } from '../textes/bus.fr.mjs';
import { hexa } from './phrases.mjs';
import { caracteres } from './serie.mjs';

const SCL = 1;
const SDA = 2;

const T = TEXTES_BUS.cases;

// The margin around a measured exchange, as a part of its duration.
const MARGE = 0.05;

// The eight bits, the first one the heaviest, then the acknowledge: 0 when given.
const bitsDe = (octet, accuse) => [
  ...Array.from({ length: 8 }, (_, i) => (octet >> (7 - i)) & 1),
  accuse ? 0 : 1,
];

// The ten bits of a serial byte, as sent: start, the lightest first, stop.
const bitsSerie = (octet) => [0, ...Array.from({ length: 8 }, (_, i) => (octet >> i) & 1), 1];

// One box for each character, rang being that of its first byte.
function casesDuMessage(octets) {
  let rang = 0;
  return caracteres(octets).map((c) => {
    const texte =
      c.texte === null ? hexa(c.octets[0]) : (TEXTES_BUS.caracteres[c.texte] ?? c.texte);
    const bits = c.octets.map(bitsSerie);
    const boite = { genre: 'caractere', texte, octets: c.octets, bits, partie: 0, rang };
    rang += c.octets.length;
    return boite;
  });
}

// [{ genre: 'debut' | 'adresse' | 'octet' | 'arret', texte, bits?: number[9], fin?, partie, rang }]
// fin: the last byte of a reading, not acknowledged.
// rang is that of the byte in its part; -1 for its start, after the last byte for the stop.
// Nothing for a doubtful exchange, whose bytes are not shown, nor for a scan.
// A serial message: [{ genre: 'caractere', texte, octets, bits: number[10][], partie: 0, rang }].
export function cases({ bus, parties, coupe, douteux, balayage }) {
  if (douteux || balayage) return [];
  if (bus === 'SERIE') return casesDuMessage(parties[0].octets);
  const liste = [];
  const debut = (partie) => ({ genre: 'debut', texte: T.debut, partie, rang: -1 });
  parties.forEach(({ adresse, sens, octets, accuses }, partie) => {
    liste.push(debut(partie), {
      genre: 'adresse',
      texte: `${hexa(adresse)} ${T[sens]}`,
      bits: bitsDe(adresse * 2 + (sens === 'lecture' ? 1 : 0), accuses[0]),
      partie,
      rang: 0,
    });
    octets.forEach((octet, i) => {
      // The board does not acknowledge the last byte that it reads.
      const fin = sens === 'lecture' && i === octets.length - 1 && !accuses[i + 1];
      liste.push({
        genre: 'octet',
        ...(fin && { fin }),
        texte: fin ? `${hexa(octet)} ${T.fin}` : hexa(octet),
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
    liste.push({ genre: 'arret', texte: T.arret, partie, rang: parties[partie].octets.length + 1 });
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

// { court, total }: the exchange cut after its first max data bytes, and how many it has; total
// null when whole. A transfer may carry thousands of them.
export function borner(echange, max) {
  const total = echange.parties.reduce((somme, p) => somme + p.octets.length, 0);
  // Nothing of a doubtful one is drawn byte by byte, and the cut could take the glitch away.
  if (total <= max || echange.douteux) return { court: echange, total: null };
  const parties = [];
  let reste = max;
  for (const partie of echange.parties) {
    const n = Math.min(reste, partie.octets.length);
    parties.push({
      ...partie,
      octets: partie.octets.slice(0, n),
      accuses: partie.accuses.slice(0, n + 1),
      reperes: partie.reperes?.slice(0, n + 1),
    });
    reste -= n;
    if (n < partie.octets.length) break;
  }
  // Measured: the window stops with the last byte kept.
  const fin = parties.at(-1).reperes?.at(-1)[1];
  return { court: { ...echange, parties, coupe: true, fin }, total };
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

// The times that SCL is high, as [from, to] in points.
function hauts(suites) {
  const liste = [];
  let point = 0;
  let haute = false;
  for (const [niveau, n] of suites) {
    if (niveau & SCL) {
      if (haute) liste.at(-1)[1] += n;
      else liste.push([point, point + n]);
    }
    haute = Boolean(niveau & SCL);
    point += n;
  }
  return liste;
}

// { suites, reperes, duree }: what was measured of an exchange that decoderI2c found in this
// capture, with a margin on each side; duree in µs, that of what is given. null without times.
export function fenetre(capture, echange) {
  if (echange.debut === undefined) return null;
  const enPoints = (us) => Math.round((us * capture.frequence) / 1e6);
  const [debut, fin] = [enPoints(echange.debut), enPoints(echange.fin)];
  const total = capture.suites.reduce((somme, [, n]) => somme + n, 0);
  // A point at least: the start of a very short exchange is an edge that needs the level before.
  const marge = Math.max(1, Math.round((fin - debut) * MARGE));
  const avant = auRepos(decouper(capture.suites, 0, debut).reverse(), marge);
  const apres = auRepos(decouper(capture.suites, fin, total), marge);
  const de = debut - avant;
  const a = fin + apres;

  const suites = decouper(capture.suites, de, a);
  // The bits of a byte read while SCL is high. The bytes come in order: one pass for all.
  const impulsions = hauts(suites);
  let k = 0;
  const reperes = {};
  for (const { bits, partie, rang } of cases(echange)) {
    if (!bits) continue;
    const [montee, descente] = echange.parties[partie].reperes[rang].map((us) => enPoints(us) - de);
    const cle = `${partie}:${rang}`;
    reperes[cle] = [montee, descente];
    while (k < impulsions.length && impulsions[k][0] < montee) k++;
    for (let i = 0; i < bits.length && impulsions[k]?.[0] < descente; i++, k++) {
      reperes[`${cle}:${i}`] = impulsions[k];
    }
  }
  return { suites, reperes, duree: ((a - de) * 1e6) / capture.frequence };
}
