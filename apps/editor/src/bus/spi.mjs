// The exchanges of the SPI bus of the connector, in a capture that the board took with its four
// lines sampled together. One byte goes each way at the same time: an exchange is
//   { bus: 'SPIEXT', origine, selection, coupe, douteux?, raison?, reglage?, debut?, fin?,
//     parties: [{ sens: 'double', envoyes, recus, reperes? }] }
// envoyes are the bytes of MOSI, recus those of MISO; reperes[i], in µs, goes from the first edge
// of the clock of the byte i to its last one. selection: whether this exchange was made with the
// selection low. raison, of a doubtful one: 'reglage' (settings unknown), 'rapide' (clock too
// fast for the capture), 'bits' (no whole bytes) or 'signal' (a clock that does not follow the
// settings). Pure functions, no UI.

// A level of the capture: one bit per line. The selection is active low.
export const SCK = 1;
export const MISO = 2;
export const MOSI = 4;
export const CS = 8;

// Without the selection, a clock that is still for longer than this ends a transfer, in s.
const SILENCE = 20e-6;

// A program does not deselect for one point only: a level of the selection that lasts no longer
// is a glitch, and is not heard. It may last over several runs, as the other lines move.
function sansParasites(suites) {
  const entendues = [];
  let selection = suites[0]?.[0] & CS;
  for (let i = 0; i < suites.length;) {
    // The runs during which the selection stays at this level, and for how long it does.
    const niveau = suites[i][0] & CS;
    let fin = i;
    let tenue = 0;
    while (fin < suites.length && (suites[fin][0] & CS) === niveau) tenue += suites[fin++][1];
    if (tenue > 1 || !i) selection = niveau;
    for (; i < fin; i++) entendues.push([(suites[i][0] & ~CS) | selection, suites[i][1]]);
  }
  return entendues;
}

// The silence that ends a transfer, in points. Without the settings, the clock may be slow
// (SoftSPI): more than three times what it usually stays at one level.
function silenceDe(suites, frequence, reglage) {
  const attentes = [];
  let avant = null;
  let dernier = null;
  let point = 0;
  for (const [niveau, n] of reglage ? [] : suites) {
    if (avant !== null && (avant ^ niveau) & SCK) {
      if (dernier !== null) attentes.push(point - dernier);
      dernier = point;
    }
    avant = niveau;
    point += n;
  }
  const usuelle = attentes.sort((a, b) => a - b)[Math.floor(attentes.length / 2)] ?? 0;
  return Math.max(SILENCE * frequence, 3 * usuelle);
}

// The changes of the lines of masque, { point, avant, niveau }, gathered in transfers: one for
// each time that the selection is low and, while it is high, one for each run of changes with no
// long silence. debut and fin of a transfer: the points where the selection falls and rises, null
// when this was not seen.
function transferts(suites, masque, silence) {
  const liste = [];
  // The transfer that goes on, with the selection low, and without it.
  let ouvert = null;
  let hors = null;
  let avant = null;
  let point = 0;
  for (const [niveau, n] of suites) {
    const change = avant !== null && (avant ^ niveau) & masque;
    if (niveau & CS) {
      if (ouvert) ouvert.fin = point;
      ouvert = null;
      if (change) {
        if (!hors || point - hors.changes.at(-1).point > silence) {
          hors = { selection: false, debut: null, fin: null, changes: [] };
          liste.push(hors);
        }
        hors.changes.push({ point, avant, niveau });
      }
    } else {
      hors = null;
      if (!ouvert) {
        const debut = avant === null ? null : point;
        ouvert = { selection: true, debut, fin: null, changes: [] };
        liste.push(ouvert);
      } else if (change) ouvert.changes.push({ point, avant, niveau });
    }
    avant = niveau;
    point += n;
  }
  return liste;
}

// The pulses of the clock, [leading edge, trailing edge]: it leaves its idle level and comes
// back. A single edge is not one, as when the clock goes to its idle level as the SPI is set up.
function impulsions(changes, polarite) {
  const liste = [];
  let montante = null;
  for (const change of changes) {
    if (Boolean(change.niveau & SCK) !== Boolean(polarite)) montante = change;
    else if (montante) {
      liste.push([montante, change]);
      montante = null;
    }
  }
  return liste;
}

// Whether the pulses do not follow a clock that stays demi points at each level: a glitch, or a
// lost pulse. While the microphone runs, the capture takes some points late: an edge may then be
// seen one point off, which the next level gives back. With one point only at each level, it
// could not be told from a lost pulse. Within a byte the clock does not wait; between two it may,
// but never less than that. In a cut transfer, whose pulses cannot be counted, one single wait
// that may be a lost pulse is one.
// The very first pulse of a transfer, when it is lost, leaves no wait and cannot be seen.
function irregulier(impulsions, demi, coupe) {
  const ecart = demi >= 2 ? 1 : 0;
  const proche = (points, attendus) => Math.abs(points - attendus) < 1 + ecart;
  const pauses = [];
  // Where the first edge of the byte should be, from its other edges: it may be one of those off.
  let bas = 0;
  let haut = 0;
  // An edge of the byte, at its rang: is there a place of the first one that suits them all?
  const suit = (point, rang) => {
    bas = Math.max(bas, point - rang * demi - ecart);
    haut = Math.min(haut, point - rang * demi + ecart);
    return haut - bas > -1;
  };
  for (let i = 0; i < impulsions.length; i++) {
    const [debut, fin] = impulsions[i].map(({ point }) => point);
    const rang = 2 * (i % 8);
    if (!rang) {
      const attente = i ? debut - impulsions[i - 1][1].point : demi;
      if (attente <= demi - 1 - ecart) return true;
      if (!proche(attente, demi)) pauses.push(attente);
      [bas, haut] = [-Infinity, Infinity];
    }
    if (!suit(debut, rang) || !suit(fin, rang + 1)) return true;
  }
  return coupe && pauses.length === 1 && proche(pauses[0], 3 * demi);
}

const octet = (bits, msb) =>
  (msb ? bits : bits.toReversed()).reduce((valeur, bit) => valeur * 2 + bit, 0);

// Under two points for each period of the clock, its pulses are lost. frequence: that of the
// capture.
export const tropRapide = (reglage, frequence) => reglage.horloge * 2 > frequence;

// reglage: { polarite, phase, msb, horloge (Hz) } of the SPI, or null when it is not known.
export function decoderSpi(capture, { reglage = null } = {}) {
  const total = capture.suites.reduce((somme, [, n]) => somme + n, 0);
  const us = (point) => (point * 1e6) / capture.frequence;
  // Of a clock too fast, nothing is read.
  const connu = !reglage ? 'reglage' : tropRapide(reglage, capture.frequence) ? 'rapide' : null;
  const suites = sansParasites(capture.suites);
  const silence = silenceDe(suites, capture.frequence, reglage);
  // A clock that is too fast may seem still: the data lines then tell that something goes on.
  const masque = connu === 'rapide' ? SCK | MISO | MOSI : SCK;
  const liste = transferts(suites, masque, silence);
  const selectionVue = liste.some(({ selection }) => selection);

  return liste.flatMap((transfert, rang) => {
    const { changes, selection } = transfert;
    const bits = connu ? [] : impulsions(changes, reglage.polarite);
    const dernier = changes.at(-1)?.point;
    const coupe = Boolean(
      capture.pleine &&
      changes.length &&
      (selection
        ? transfert.fin === null
        : rang === liste.length - 1 && total - dernier <= silence),
    );
    // Beside the selections, a few edges are those of the program that sets the lines up: only
    // a whole byte is a transfer.
    const aCote = selectionVue && !selection;
    // No clock, no exchange. A single edge is the clock that goes to its idle level.
    let vu = bits.length >= (aCote ? 8 : 1);
    if (connu === 'reglage') vu = changes.length > (aCote ? 15 : 1);
    else if (connu === 'rapide') vu = changes.length > 1;
    if (!vu) return [];

    let raison = connu;
    if (!raison && !coupe && bits.length % 8) raison = 'bits';
    if (!raison && irregulier(bits, capture.frequence / (2 * reglage.horloge), coupe))
      raison = 'signal';
    const envoyes = [];
    const recus = [];
    const reperes = [];
    for (let i = 0; !raison && i + 8 <= bits.length; i += 8) {
      const siens = bits.slice(i, i + 8);
      // The level seen just before the edge that reads: the leading one, or the trailing one.
      const lire = (ligne) =>
        octet(
          siens.map((fronts) => (fronts[reglage.phase].avant & ligne ? 1 : 0)),
          reglage.msb,
        );
      envoyes.push(lire(MOSI));
      recus.push(lire(MISO));
      reperes.push([us(siens[0][0].point), us(siens[7][1].point)]);
    }
    const debut = transfert.debut ?? bits[0]?.[0].point ?? changes[0]?.point ?? 0;
    let fin = transfert.fin ?? bits.at(-1)?.[1].point ?? dernier ?? total;
    if (coupe) fin = total;
    return {
      bus: 'SPIEXT',
      origine: 'mesure',
      selection,
      coupe,
      ...(raison && { douteux: true, raison }),
      ...(reglage && { reglage }),
      debut: us(debut),
      fin: us(fin),
      parties: [{ sens: 'double', envoyes, recus, reperes }],
    };
  });
}
