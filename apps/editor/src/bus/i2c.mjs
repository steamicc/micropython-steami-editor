// Decodes the I2C exchanges of a capture that the board took with its two lines
// sampled together. Pure functions, no UI.

// A level of the capture: one bit per line.
const SCL = 1;
const SDA = 2;

// Why a capture must not be shown, or null. The board measured the duration on
// its own clock: a number of points that does not match it means a hole.
export function controler({ frequence, points, duree, pleine, defaut }) {
  if (defaut) return defaut;
  const attendu = (duree * frequence) / 1e6;
  // A full memory stopped the capture before the end of the measure.
  const manque = pleine ? attendu < 0.98 * points : points < 0.98 * attendu;
  const trop = !pleine && points > attendu + frequence * 100e-6;
  return manque || trop ? 'points' : null;
}

export function ligneBloquee({ suites }) {
  const basse = (ligne) => suites.length > 0 && suites.every(([niveau]) => !(niveau & ligne));
  if (basse(SCL)) return 'SCL';
  return basse(SDA) ? 'SDA' : null;
}

// SDA changing while SCL stays high is a start or a stop. A bit is SDA when SCL
// rises, and each byte takes nine of them, the last one for the acknowledge.
export function decoderI2c(capture, { bus = 'I2CINT' } = {}) {
  const us = (point) => (point * 1e6) / capture.frequence;
  const fin = us(capture.suites.reduce((somme, [, n]) => somme + n, 0));
  const echanges = [];
  let echange = null;
  let partie = null;
  // Bits of the byte in progress, with the time of its first clock pulse.
  let bits = [];
  let debutOctet;
  // Marker of the last byte, until SCL falls after its acknowledge.
  let repere = null;
  let avant = null;
  let point = 0;
  let front = null;

  const ajouterOctet = () => {
    const octet = bits.slice(0, 8).reduce((valeur, bit) => valeur * 2 + bit, 0);
    if (!partie) {
      const sens = octet & 1 ? 'lecture' : 'ecriture';
      partie = { adresse: octet >> 1, sens, octets: [], accuses: [], reperes: [] };
      echange.parties.push(partie);
    } else partie.octets.push(octet);
    repere = [debutOctet, fin];
    partie.accuses.push(bits[8] === 0);
    partie.reperes.push(repere);
    bits = [];
  };

  for (const [niveau, n] of capture.suites) {
    const change = avant === null ? 0 : avant ^ niveau;
    if (change & SCL) {
      // A phase of a single point may hide a shorter one that was not sampled.
      if (echange && front !== null && point - front === 1) echange.douteux = true;
      front = point;
      if (!(niveau & SCL)) {
        if (repere) repere[1] = us(point);
        repere = null;
      } else if (echange) {
        // Nothing tells whether SDA changed before or after this rise.
        if (change & SDA) echange.douteux = true;
        if (bits.length === 0) debutOctet = us(point);
        bits.push(niveau & SDA ? 1 : 0);
        if (bits.length === 9) ajouterOctet();
      }
    } else if (change & SDA && niveau & SCL) {
      const arret = Boolean(niveau & SDA);
      if (echange) {
        // The only bit left over is the clock pulse that leads to this
        // condition: otherwise a pulse is missing, or there is one too many.
        if (bits.length !== 1) echange.douteux = true;
        if (arret) {
          echange.fin = us(point);
          echange = null;
        }
      }
      if (!arret && !echange) {
        echange = {
          bus,
          origine: 'mesure',
          coupe: false,
          douteux: false,
          debut: us(point),
          fin,
          parties: [],
        };
        echanges.push(echange);
      }
      partie = null;
      bits = [];
      repere = null;
    }
    avant = niveau;
    point += n;
  }
  if (echange) echange.coupe = true;
  // Without a whole address byte there is nothing to tell.
  return echanges.filter((e) => e.parties.length > 0);
}
