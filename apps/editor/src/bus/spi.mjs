// The exchanges of the SPI bus of the connector, in a capture that the board took with its four
// lines sampled together. One byte goes each way at the same time: an exchange is
//   { bus: 'SPIEXT', origine, selection, coupe, douteux?, raison?, reglage?, debut?, fin?,
//     parties: [{ sens: 'double', envoyes, recus, reperes? }] }
// envoyes are the bytes of MOSI, recus those of MISO; reperes[i], in µs, goes from the first edge
// of the clock of the byte i to its last one. selection: whether the selection was seen. raison,
// of a doubtful one: 'reglage' (settings unknown), 'rapide' (clock too fast for the capture) or
// 'bits' (no whole bytes). Pure functions, no UI.

// A level of the capture: one bit per line. The selection is active low.
export const SCK = 1;
export const MISO = 2;
export const MOSI = 4;
export const CS = 8;

// Without the selection, a clock that is still for longer than this ends a transfer, in s.
const SILENCE = 20e-6;

// The changes of the lines of masque, { point, avant, niveau }, gathered in transfers: one for
// each time that the selection is low, or, without it, one for each run of changes with no long
// silence. debut and fin of a transfer: the points where the selection falls and rises, null
// when this was not seen.
function transferts({ suites, frequence }, selection, masque) {
  const liste = [];
  let ouvert = null;
  let avant = null;
  let point = 0;
  for (const [niveau, n] of suites) {
    const change = avant !== null && (avant ^ niveau) & masque;
    if (selection) {
      if (niveau & CS) {
        if (ouvert) ouvert.fin = point;
        ouvert = null;
      } else if (!ouvert) {
        ouvert = { debut: avant === null ? null : point, fin: null, changes: [] };
        liste.push(ouvert);
      } else if (change) ouvert.changes.push({ point, avant, niveau });
    } else if (change) {
      if (!ouvert || point - ouvert.changes.at(-1).point > SILENCE * frequence) {
        ouvert = { debut: null, fin: null, changes: [] };
        liste.push(ouvert);
      }
      ouvert.changes.push({ point, avant, niveau });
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

const octet = (bits, msb) =>
  (msb ? bits : bits.toReversed()).reduce((valeur, bit) => valeur * 2 + bit, 0);

// reglage: { polarite, phase, msb, horloge (Hz) } of the SPI, or null when it is not known.
export function decoderSpi(capture, { reglage = null } = {}) {
  const total = capture.suites.reduce((somme, [, n]) => somme + n, 0);
  const us = (point) => (point * 1e6) / capture.frequence;
  // Under two points for each period of the clock, its pulses are lost: nothing is read.
  const connu = !reglage ? 'reglage' : reglage.horloge * 2 > capture.frequence ? 'rapide' : null;
  const selection = capture.suites.some(([niveau]) => !(niveau & CS));
  // A clock that is too fast may seem still: the data lines then tell that something goes on.
  const masque = connu === 'rapide' ? SCK | MISO | MOSI : SCK;

  return transferts(capture, selection, masque).flatMap((transfert) => {
    const { changes } = transfert;
    const bits = connu ? [] : impulsions(changes, reglage.polarite);
    const dernier = changes.at(-1)?.point;
    const coupe = Boolean(
      capture.pleine &&
      changes.length &&
      (selection ? transfert.fin === null : total - dernier <= SILENCE * capture.frequence),
    );
    // No clock, no exchange. With one that is too fast, the selection is all that may be seen.
    let vu = coupe || bits.length > 0;
    if (connu === 'reglage') vu = changes.length > 1;
    else if (connu === 'rapide') vu = selection || changes.length > 1;
    if (!vu) return [];

    const raison = connu ?? (!coupe && bits.length % 8 ? 'bits' : null);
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
