// An exchange or a serial message cut into what the view shows of it: its boxes, and the levels
// of its lines with the place of each byte and bit. Pure functions, no UI. Levels and suites as in
// i2c.mjs; of a serial message (serie.mjs), TX alone; of a Jacdac exchange (jacdac.mjs), its one
// wire; of an SPI exchange (spi.mjs), its four lines.
//
// A key of reperes is `partie:rang` for a byte and `partie:rang:bit` for one of its bits.
// I2C: rang 0 is the address, a byte has nine bits, it goes from the first rise of SCL to the
// fall after the ninth pulse, a bit is the time during which SCL is high. Serial and Jacdac: rang
// is that of the byte, which has ten bits of the same width, from the start to the stop. SPI: rang is
// that of the byte, the one sent and the one received at once; it has eight bits, a bit is a pulse
// of the clock, and the byte goes from the first edge of the clock to the last one.
import { TEXTES_BUS } from '../textes/bus.fr.mjs';
import { paquets } from './jacdac.mjs';
import { dire, hexa, valeurDuPaquet } from './phrases.mjs';
import { caracteres, montrer } from './serie.mjs';
import { CS, MISO, MOSI, SCK } from './spi.mjs';

const SCL = 1;
const SDA = 2;
const TX = 2;
const JACDAC = 1;

const T = TEXTES_BUS.cases;

// The margin around a measured exchange, as a part of its duration.
const MARGE = 0.05;

// The eight bits, the first one the heaviest, then the acknowledge: 0 when given.
const bitsDe = (octet, accuse) => [
  ...Array.from({ length: 8 }, (_, i) => (octet >> (7 - i)) & 1),
  accuse ? 0 : 1,
];

// The ten bits of a serial or Jacdac byte, as sent: start, the lightest first, stop.
const bitsSerie = (octet) => [0, ...Array.from({ length: 8 }, (_, i) => (octet >> i) & 1), 1];

// One box for each character, rang being that of its first byte.
function casesDuMessage(octets) {
  let rang = 0;
  return caracteres(octets).map((c) => {
    const brut = c.texte === null;
    const texte = brut ? hexa(c.octets[0]) : (TEXTES_BUS.caracteres[c.texte] ?? montrer(c.texte));
    const bits = c.octets.map(bitsSerie);
    const boite = {
      genre: 'caractere',
      texte,
      octets: c.octets,
      bits,
      partie: 0,
      rang,
      ...(brut && { brut }),
    };
    rang += c.octets.length;
    return boite;
  });
}

// The eight bits of an SPI byte, in the order in which they go.
const bitsSpi = (octet, msb) =>
  Array.from({ length: 8 }, (_, i) => (octet >> (msb ? 7 - i : i)) & 1);

// The character of a byte that has one to show beside its value.
const signeDe = (octet) => (octet > 0x20 && octet < 0x7f ? String.fromCharCode(octet) : undefined);

// One box for each byte, what is sent and what is received together: their two rows line up.
function casesSpi({ parties: [{ envoyes, recus }], reglage }) {
  const msb = reglage?.msb ?? true;
  return envoyes.map((octet, rang) => ({
    genre: 'octet',
    texte: hexa(octet),
    recu: hexa(recus[rang]),
    signe: signeDe(octet),
    signeRecu: signeDe(recus[rang]),
    bits: bitsSpi(octet, msb),
    bitsRecus: bitsSpi(recus[rang], msb),
    partie: 0,
    rang,
  }));
}

// The boxes of a frame, all its bytes. genre: 'controle', 'taille', 'drapeaux', 'module', then for
// each packet 'taille', 'service', 'commande', 'valeur' and 'remplissage', these two when there is
// some. A wrong or cut frame has one box for each byte, 'octet': nothing tells what they are. So
// do the bytes of a right one that make no packet, when a size goes past its end. A value has the
// bits of its first max bytes only, and omis says how many others it has. So does the last box of
// the 'octet' ones, of which there are max at most.
function casesDeLaTrame(echange, partie, max) {
  const { octets } = echange.parties[partie];
  const liste = [];
  let rang = 0;
  const poser = (genre, n, texte) => {
    const siens = octets.slice(rang, rang + n);
    liste.push({
      genre,
      nom: TEXTES_BUS.jacdac.cases[genre],
      texte:
        texte ??
        hexa(
          siens.reduceRight((somme, octet) => somme * 256 + octet, 0),
          n * 2,
        ),
      octets: siens,
      bits: (genre === 'valeur' ? siens.slice(0, max) : siens).map(bitsSerie),
      ...(genre === 'valeur' && n > max && { omis: n - max }),
      partie,
      rang,
    });
    rang += n;
  };
  const poserLesAutres = () => {
    const fin = Math.min(octets.length, rang + max);
    while (rang < fin) poser('octet', 1);
    if (rang < octets.length) liste.at(-1).omis = octets.length - rang;
  };
  if (echange.coupe || echange.douteux) {
    poserLesAutres();
    return liste;
  }
  poser('controle', 2);
  poser('taille', 1, `${octets[2]}`);
  poser('drapeaux', 1);
  poser(
    'module',
    8,
    octets
      .slice(4, 6)
      .map((o) => o.toString(16).padStart(2, '0'))
      .join(''),
  );
  for (const paquet of paquets(octets)) {
    const { index, charge } = paquet;
    poser('taille', 1, `${charge.length}`);
    poser('service', 1, `${index}`);
    poser('commande', 2);
    if (charge.length) {
      poser('valeur', charge.length, valeurDuPaquet(echange, paquet)?.texte ?? dire(charge));
    }
    const reste = Math.min(-charge.length & 3, octets.length - rang);
    if (reste) poser('remplissage', reste, dire(octets.slice(rang, rang + reste)));
  }
  poserLesAutres();
  return liste;
}

// [{ genre: 'debut' | 'adresse' | 'octet' | 'arret', texte, bits?: number[9], fin?, partie, rang }]
// fin: the last byte of a reading, not acknowledged.
// rang is that of the byte in its part; -1 for its start, after the last byte for the stop.
// Nothing for a doubtful exchange, whose bytes are not shown, nor for a scan.
// An SPI exchange: [{ genre: 'octet', texte, recu, signe?, signeRecu?, bits: number[8],
// bitsRecus: number[8], partie: 0, rang }], texte and bits being those of the byte sent.
// A serial message: [{ genre: 'caractere', texte, octets, bits: number[10][], partie: 0, rang,
// brut? }], brut for a byte that is not of a text. A Jacdac exchange: [{ genre, nom, texte,
// octets, bits: number[10][], omis?, partie, rang }], nom being what the box holds, and max how
// many bytes of a value have their bits, and how many are told of a wrong frame (casesDeLaTrame).
export function cases(echange, max = Infinity) {
  const { bus, parties, coupe, douteux, balayage } = echange;
  if (bus === 'JACDAC') {
    return parties.flatMap((_, partie) => casesDeLaTrame(echange, partie, max));
  }
  if (douteux || balayage) return [];
  if (bus === 'SERIE') return casesDuMessage(parties[0].octets);
  if (bus === 'SPIEXT') return casesSpi(echange);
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

// A run added to suites, one with the last one at the same level.
function ajouterSuite(suites, niveau, n) {
  if (suites.at(-1)?.[0] === niveau) suites.at(-1)[1] += n;
  else suites.push([niveau, n]);
}

// The ten bits of the byte at rang, between its two marks.
function marquerOctet(reperes, rang, de, a, partie = 0) {
  const largeur = (a - de) / 10;
  const cle = `${partie}:${rang}`;
  reperes[cle] = [de, a];
  for (let i = 0; i < 10; i++) {
    reperes[`${cle}:${i}`] = [de + i * largeur, de + (i + 1) * largeur];
  }
}

// TX at rest before and after, the bytes back to back.
function schemaDuMessage(liste) {
  const suites = [];
  const reperes = {};
  let point = 0;
  const poser = (bit, n) => {
    ajouterSuite(suites, bit ? TX : 0, n);
    point += n;
  };
  poser(1, 8);
  for (const { bits, rang } of liste) {
    bits.forEach((octet, k) => {
      marquerOctet(reperes, rang + k, point, point + 40);
      for (const bit of octet) poser(bit, 4);
    });
  }
  poser(1, 8);
  return { suites, reperes };
}

// The wire at rest before, between and after the frames, each one between its two breaks. A bit
// is 4 points wide, as at 4 MHz.
function schemaJacdac(liste) {
  const suites = [];
  const reperes = {};
  let point = 0;
  const poser = (bit, n) => {
    ajouterSuite(suites, bit ? JACDAC : 0, n);
    point += n;
  };
  const pause = () => poser(0, 48);
  poser(1, 24);
  liste.forEach(({ bits, partie, rang }, i) => {
    if (partie !== liste[i - 1]?.partie) {
      pause();
      poser(1, 24);
    }
    bits.forEach((octet, k) => {
      marquerOctet(reperes, rang + k, point, point + 40, partie);
      for (const bit of octet) poser(bit, 4);
    });
    if (partie !== liste[i + 1]?.partie) {
      poser(1, 8);
      pause();
      poser(1, 24);
    }
  });
  return { suites, reperes };
}

// The selection falls (but in a continuation), then rises unless the exchange is cut; without it,
// it stays high. A bit is 4 points wide, the data still and the clock away from its idle level in
// the middle: every mode reads it. Mode 0 without settings.
function schemaSpi(liste, { selection, coupe, reglage, reprise }) {
  const repos = reglage?.polarite ? SCK : 0;
  const choisi = selection === false ? CS : 0;
  const suites = [];
  const reperes = {};
  let point = 0;
  const poser = (niveau, n) => {
    ajouterSuite(suites, niveau, n);
    point += n;
  };
  // What follows a cut exchange has no new selection: it stays as it was.
  if (!reprise) poser(CS | repos, 8);
  poser(choisi | repos, reprise ? 12 : 4);
  for (const { bits, bitsRecus, rang } of liste) {
    const cle = `0:${rang}`;
    bits.forEach((bit, i) => {
      const donnees = choisi | (bit ? MOSI : 0) | (bitsRecus[i] ? MISO : 0);
      poser(donnees | repos, 1);
      reperes[`${cle}:${i}`] = [point, point + 2];
      poser(donnees | (repos ^ SCK), 2);
      poser(donnees | repos, 1);
    });
    reperes[cle] = [reperes[`${cle}:0`][0], reperes[`${cle}:7`][1]];
  }
  if (!coupe) {
    poser(choisi | repos, 4);
    poser(CS | repos, 8);
  }
  return { suites, reperes };
}

// { suites, reperes }: a regular drawing of the exchange or of the message, without any time. max:
// that of cases(), the other bytes of a value are not drawn.
export function schema(echange, max) {
  const liste = cases(echange, max);
  if (echange.bus === 'SERIE') return schemaDuMessage(liste);
  if (echange.bus === 'JACDAC') return schemaJacdac(liste);
  if (echange.bus === 'SPIEXT') return schemaSpi(liste, echange);
  const suites = [];
  const reperes = {};
  let point = 0;
  const poser = (niveau, n) => {
    ajouterSuite(suites, niveau, n);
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

// The first max bytes of a serial message, fewer not to cut inside a character.
function bornerMessage(message, max) {
  const [partie] = message.parties;
  let n = 0;
  for (const { octets } of caracteres(partie.octets)) {
    if (n + octets.length > max) break;
    n += octets.length;
  }
  const court = {
    ...partie,
    octets: partie.octets.slice(0, n),
    reperes: partie.reperes?.slice(0, n),
  };
  // Measured: the window stops with the last byte kept.
  const fin = court.reperes?.at(-1)?.[1];
  return { ...message, parties: [court], coupe: true, fin };
}

// The first max bytes of an SPI exchange, in each way.
function bornerSpi(echange, max) {
  const [partie] = echange.parties;
  const total = partie.envoyes.length;
  if (total <= max || echange.douteux) return { court: echange, total: null };
  const court = {
    ...partie,
    envoyes: partie.envoyes.slice(0, max),
    recus: partie.recus.slice(0, max),
    reperes: partie.reperes?.slice(0, max),
  };
  const fin = court.reperes?.at(-1)?.[1];
  return { court: { ...echange, parties: [court], coupe: true, fin }, total };
}

// { court, total }: the exchange cut after its first max data bytes, and how many it has; total
// null when whole. A transfer may carry thousands of them, but a Jacdac frame 252 at most: its
// exchange stays whole, as a cut one would lose its meaning.
export function borner(echange, max) {
  if (echange.bus === 'JACDAC') return { court: echange, total: null };
  if (echange.bus === 'SPIEXT') return bornerSpi(echange, max);
  const total = echange.parties.reduce((somme, p) => somme + p.octets.length, 0);
  // Nothing of a doubtful one is drawn byte by byte, and the cut could take the glitch away.
  if (total <= max || echange.douteux) return { court: echange, total: null };
  if (echange.bus === 'SERIE') return { court: bornerMessage(echange, max), total };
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
export function decouper(suites, de, a) {
  const morceaux = [];
  let point = 0;
  for (const [niveau, n] of suites) {
    const long = Math.min(point + n, a) - Math.max(point, de);
    if (long > 0) morceaux.push([niveau, long]);
    point += n;
  }
  return morceaux;
}

// How many points, taken from the first of these runs and up to marge, have the lines of masque at
// rest: beyond, another exchange or message is on them.
function auRepos(suites, marge, repos, masque = -1) {
  let points = 0;
  for (const [niveau, n] of suites) {
    if ((niveau & masque) !== repos || points >= marge) break;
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

// The runs of one line alone: TX without what comes on RX, or the wire of Jacdac.
function deLaLigne(suites, ligne) {
  const liste = [];
  for (const [niveau, n] of suites) ajouterSuite(liste, niveau & ligne, n);
  return liste;
}

// The marks of the bytes of a measured message, those of decoderSerie.
function reperesDuMessage(message, enPoint) {
  const reperes = {};
  for (const { octets, rang } of cases(message)) {
    for (let k = rang; k < rang + octets.length; k++) {
      marquerOctet(reperes, k, ...message.parties[0].reperes[k].map(enPoint));
    }
  }
  return reperes;
}

// The marks of the bytes of measured frames, those of enTrames.
function reperesDesTrames({ parties }, enPoint) {
  const reperes = {};
  parties.forEach((partie, k) =>
    partie.reperes.forEach((repere, rang) =>
      marquerOctet(reperes, rang, ...repere.map(enPoint), k),
    ),
  );
  return reperes;
}

// The marks of a measured I2C exchange: the bits of a byte are read while SCL is high.
function reperesDeLEchange(echange, suites, enPoint) {
  // The bytes come in order: one pass for all.
  const impulsions = hauts(suites);
  let k = 0;
  const reperes = {};
  for (const { bits, partie, rang } of cases(echange)) {
    if (!bits) continue;
    const [montee, descente] = echange.parties[partie].reperes[rang].map(enPoint);
    const cle = `${partie}:${rang}`;
    reperes[cle] = [montee, descente];
    while (k < impulsions.length && impulsions[k][0] < montee) k++;
    for (let i = 0; i < bits.length && impulsions[k]?.[0] < descente; i++, k++) {
      reperes[`${cle}:${i}`] = impulsions[k];
    }
  }
  return reperes;
}

// The marks of the bytes of a measured SPI exchange: two edges of the clock for each bit, from the
// first edge of the byte to its last one.
function reperesSpi({ parties: [partie] }, suites, enPoint) {
  const fronts = [];
  let point = 0;
  for (const [i, [niveau, n]] of suites.entries()) {
    if (i && (niveau ^ suites[i - 1][0]) & SCK) fronts.push(point);
    point += n;
  }
  const reperes = {};
  // The bytes come in order: one pass for all.
  let k = 0;
  partie.reperes.forEach((repere, rang) => {
    const [de, a] = repere.map(enPoint);
    const cle = `0:${rang}`;
    reperes[cle] = [de, a];
    while (k < fronts.length && fronts[k] < de) k++;
    for (let i = 0; i < 8 && fronts[k + 1] <= a; i++, k += 2) {
      reperes[`${cle}:${i}`] = [fronts[k], fronts[k + 1]];
    }
  });
  return reperes;
}

// { suites, reperes, duree }: what was measured of an exchange that decoderI2c, decoderSpi or
// decoderJacdac found in this capture, or of a message that decoderSerie found, with a margin on
// each side; duree in µs, that of what is given. null without times.
export function fenetre(capture, echange) {
  if (echange.debut === undefined) return null;
  // The line of a bus that has a single one: at rest, it is high.
  const seule = { SERIE: TX, JACDAC }[echange.bus];
  const lignes = seule ? deLaLigne(capture.suites, seule) : capture.suites;
  const repos = seule ?? SCL | SDA;
  const enPoints = (us) => Math.round((us * capture.frequence) / 1e6);
  const [debut, fin] = [enPoints(echange.debut), enPoints(echange.fin)];
  const total = lignes.reduce((somme, [, n]) => somme + n, 0);
  // A point at least: the start of a very short exchange is an edge that needs the level before.
  const marge = Math.max(1, Math.round((fin - debut) * MARGE));
  // At rest, the clock and the selection of SPI are as right beside the exchange; its data lines
  // may hold any level.
  const points = (morceaux) =>
    echange.bus === 'SPIEXT'
      ? auRepos(morceaux, marge, morceaux[0]?.[0] & (SCK | CS), SCK | CS)
      : auRepos(morceaux, marge, repos);
  const avant = points(decouper(lignes, 0, debut).reverse());
  const apres = points(decouper(lignes, fin, total));
  const de = debut - avant;
  const a = fin + apres;

  const suites = decouper(lignes, de, a);
  const enPoint = (us) => enPoints(us) - de;
  const marquer = { SERIE: reperesDuMessage, JACDAC: reperesDesTrames }[echange.bus];
  let reperes;
  if (echange.bus === 'SPIEXT') reperes = reperesSpi(echange, suites, enPoint);
  else reperes = marquer ? marquer(echange, enPoint) : reperesDeLEchange(echange, suites, enPoint);
  return { suites, reperes, duree: ((a - de) * 1e6) / capture.frequence };
}
