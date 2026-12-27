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

// A pulse of SDA of a single point that begins or ends while SCL is high: a glitch that reads as a
// start or a stop.
function parasite(suites, k) {
  if (k < 1 || k + 1 >= suites.length || suites[k][1] !== 1) return false;
  const [avant, niveau, apres] = [suites[k - 1][0], suites[k][0], suites[k + 1][0]];
  const impulsion = (avant ^ niveau) & SDA && !((avant ^ apres) & SDA);
  return Boolean(impulsion && niveau & SCL && (avant | apres) & SCL);
}

// A pulse of SCL of a single point ends here, on an idle bus: a glitch, not a clock.
function parasiteScl(suites, k) {
  if (k < 2 || suites[k - 1][1] !== 1 || suites[k - 1][0] !== SDA) return false;
  return suites[k - 2][0] === (SCL | SDA) && suites[k][0] === (SCL | SDA);
}

// Whether this writing holds a repeated start that was not seen, the high phase of SCL around it
// being lost: the bits stay aligned, the address of the reading passes for a byte written, and the
// last byte read, which the board refuses, for one that the component refuses. SCL then seems low
// before that address for longer than one of its periods (1.5 at least on the captures, where it is
// 0.8 at most between two bytes). A byte lasts for 8 periods and the high phase of the ninth.
const repriseManquee = ({ adresse, sens, octets, accuses, reperes }) =>
  sens === 'ecriture' &&
  !accuses.at(-1) &&
  octets.some((octet, i) => {
    const [debut, fin] = reperes[i + 1];
    return octet === adresse * 2 + 1 && debut - reperes[i][1] > (fin - debut) / 8;
  });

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
  // Clock pulses without a start, and no stop since: something was missed.
  let departDouteux = false;

  const ouvrir = (douteux) => {
    echange = {
      bus,
      origine: 'mesure',
      coupe: false,
      douteux,
      debut: us(point),
      fin,
      parties: [],
    };
    echanges.push(echange);
  };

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

  for (const [k, [niveau, n]] of capture.suites.entries()) {
    const change = avant === null ? 0 : avant ^ niveau;
    // Only the exchanges open at an edge of the glitch: those that a stop closed before are whole.
    const suspect = parasite(capture.suites, k) || parasite(capture.suites, k - 1);
    if (suspect && echange) echange.douteux = true;
    if (change & SCL) {
      // A phase of a single point may hide a shorter one that was not sampled.
      const phase = front === null ? null : point - front;
      if (echange && phase === 1) echange.douteux = true;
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
      } else if (echanges.length || !parasiteScl(capture.suites, k)) {
        // After an exchange, even a single point may be what is left of its clock.
        departDouteux = true;
        // The last stop may have been a false one. A shorter low phase is a glitch after it.
        if (phase > 1 && echanges.length) echanges.at(-1).douteux = true;
      }
      // Both lines falling together on an idle bus may be a start that was not sampled.
      if (!echange && !departDouteux && avant === (SCL | SDA) && niveau === 0) ouvrir(true);
    } else if (change & SDA && niveau & SCL) {
      const arret = Boolean(niveau & SDA);
      if (echange) {
        // The only bit left over is the clock pulse that leads to this
        // condition: otherwise a pulse is missing, or there is one too many.
        if (bits.length !== 1) echange.douteux = true;
        if (partie && repriseManquee(partie)) echange.douteux = true;
        if (arret) {
          // A false stop would leave the rest of its exchange to come.
          departDouteux = suspect && (echange.parties.length > 0 || bits.length > 1);
          echange.fin = us(point);
          echange = null;
        }
      } else if (arret && !suspect) {
        // A stop on an idle bus: the next start is a sure one again.
        departDouteux = false;
      }
      if (!arret && !echange) ouvrir(suspect || departDouteux);
      partie = null;
      bits = [];
      repere = null;
    }
    if (suspect && echange) echange.douteux = true;
    avant = niveau;
    point += n;
  }
  if (echange) echange.coupe = true;
  // Without a whole address byte, only a doubt or a cut is worth telling.
  return echanges.filter((e) => e.parties.length > 0 || e.douteux || e.coupe);
}
