// The messages of the serial line, from the board to the computer, in a capture that the board
// took of its two lines together, and the characters that their bytes make. A message goes up to
// its end of line, and has the shape of an I2C exchange (bus/phrases.mjs). Pure functions, no UI.

// A level of the capture: one bit per line. Only what the board sends is read.
const TX = 2;

const FIN_DE_LIGNE = 0x0a;
// The raw REPL writes it once the program has ended: what follows is not of the program.
const FIN_DU_PROGRAMME = 0x04;

// The level of TX at each point.
function niveauxDeTx({ suites }) {
  const tx = new Uint8Array(suites.reduce((somme, [, n]) => somme + n, 0));
  let point = 0;
  for (const [niveau, n] of suites) tx.fill(niveau & TX ? 1 : 0, point, (point += n));
  return tx;
}

// 8N1: a start bit at 0, eight bits from the lightest one, a stop bit at 1. Each bit is read in
// its middle, counted from the falling edge of the start. A doubt ends the decoding: nothing
// tells where the next byte starts, nor what a byte read further on would be.
function lire(capture, debit) {
  const tx = niveauxDeTx(capture);
  const bit = capture.frequence / debit;
  const us = (point) => (point * 1e6) / capture.frequence;
  const messages = [];
  let finVue = false;
  // The message whose end of line has not come.
  let message = null;

  // Its end is that of the capture, until a byte gives it one.
  const ouvrir = (de) => {
    message ??=
      messages[
        messages.push({
          bus: 'SERIE',
          origine: 'mesure',
          coupe: false,
          douteux: false,
          debut: us(de),
          fin: us(tx.length),
          parties: [{ sens: 'ecriture', octets: [], reperes: [] }],
        }) - 1
      ];
    return message;
  };
  // Doubtful or cut: up to the end of the capture, which shows the byte that explains it.
  const marquer = (marque, de) => Object.assign(ouvrir(de), { [marque]: true, fin: us(tx.length) });

  // A glitch is over before the middle of the start bit, and the line then stays high for the
  // rest of that bit. A damaged start falls again.
  const retombe = (de) => {
    const haut = tx.indexOf(1, de);
    return haut >= 0 && tx.subarray(haut, Math.ceil(de + bit)).includes(0);
  };
  // Whether a level that starts between these two points lasts less than half a bit.
  const tropBref = (de, a) => {
    for (let debut = de, i = de + 1; i < tx.length && debut <= a; i++) {
      if (tx[i] === tx[i - 1]) continue;
      if (i - debut < bit / 2) return true;
      debut = i;
    }
    return false;
  };

  // Started in the middle of a byte.
  if (tx.length && !tx[0]) marquer('douteux', 0);
  else {
    for (let i = 1; i < tx.length; i++) {
      // A falling edge.
      if (tx[i] || !tx[i - 1]) continue;
      const milieu = (rang) => Math.floor(i + (rang + 0.5) * bit);
      // Too late to tell a start from a glitch: only a line that has not ended can be cut here.
      if (milieu(0) >= tx.length) {
        if (message && !tx[tx.length - 1]) marquer('coupe', i);
        break;
      }
      const haut = tx[milieu(0)];
      if (haut && !retombe(i)) continue;
      const arret = milieu(9);
      const entier = arret < tx.length;
      if (haut || tropBref(i, Math.min(arret, tx.length - 1)) || (entier && !tx[arret])) {
        marquer('douteux', i);
        message = null;
        break;
      }
      if (!entier) {
        marquer('coupe', i);
        break;
      }
      let octet = 0;
      for (let k = 0; k < 8; k++) octet |= tx[milieu(k + 1)] << k;
      if (octet === FIN_DU_PROGRAMME) {
        message = null;
        finVue = true;
        break;
      }
      // The stop bit ends where the next start falls, when the clock of the sender is a bit fast.
      let fin = arret;
      while (fin < i + 10 * bit && fin < tx.length && tx[fin]) fin++;
      const repere = [us(i), us(Math.min(fin, i + 10 * bit))];
      const { octets, reperes } = ouvrir(i).parties[0];
      octets.push(octet);
      reperes.push(repere);
      message.fin = repere[1];
      if (octet === FIN_DE_LIGNE) message = null;
      i = arret;
    }
  }
  // A full memory stopped the capture: the rest of the line may be missing.
  if (capture.pleine && message) marquer('coupe');
  return { messages, finVue };
}

export const decoderSerie = (capture, { debit = 115200 } = {}) => lire(capture, debit).messages;

// Whether the capture holds the 0x04 that the raw REPL writes as soon as the program ends. After a
// doubt it is not looked for.
export const finDuProgrammeVue = (capture, { debit = 115200 } = {}) => lire(capture, debit).finVue;

// The bytes cut after each end of line.
export function enMessages(octets) {
  const messages = [];
  let debut = 0;
  octets.forEach((octet, i) => {
    if (octet !== FIN_DE_LIGNE && i < octets.length - 1) return;
    messages.push(octets.slice(debut, i + 1));
    debut = i + 1;
  });
  return messages;
}

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
// Those that are shown, by a label.
const CONTROLES_DITS = '\r\n\t';

// How many bytes the character that starts with this one takes, 0 if none starts so.
function largeur(octet) {
  if (octet < 0x80) return 1;
  if (octet >> 5 === 0b110) return 2;
  if (octet >> 4 === 0b1110) return 3;
  return octet >> 3 === 0b11110 ? 4 : 0;
}

// The character that these bytes are, or null.
function caractere(octets) {
  let texte;
  try {
    texte = UTF8.decode(Uint8Array.from(octets));
  } catch {
    return null;
  }
  return /\p{Cc}/u.test(texte) && !CONTROLES_DITS.includes(texte) ? null : texte;
}

// What would be seen as nothing, or would turn the sentence around it: the format characters
// and the other spaces. A joiner or a tag inside an emoji is part of it.
const INVISIBLES =
  /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F])\u200D|\u200D(?!\p{Extended_Pictographic})|(?<!\u{1F3F4}[\u{E0020}-\u{E007E}]*)[\u{E0020}-\u{E007F}]|(?! |\u200D|[\u{E0020}-\u{E007F}])[\p{Cf}\p{Z}]/gu;

// The text with those written as codes: U+202E.
export const montrer = (texte) =>
  texte.replace(
    INVISIBLES,
    (signe) => `U+${signe.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
  );

// [{ texte, octets }], texte null for a byte that is not of a text.
export function caracteres(octets) {
  const liste = [];
  for (let i = 0; i < octets.length;) {
    const n = largeur(octets[i]);
    const siens = octets.slice(i, i + n);
    const texte = n && siens.length === n ? caractere(siens) : null;
    liste.push({ texte, octets: texte === null ? [octets[i]] : siens });
    i += texte === null ? 1 : n;
  }
  return liste;
}

// The bytes without those of a character that a cut left unfinished at their end.
export function sansCaractereCoupe(octets) {
  for (let k = 1; k <= Math.min(3, octets.length); k++) {
    const octet = octets[octets.length - k];
    // A continuation byte: the head is before.
    if (octet >> 6 !== 0b10) return largeur(octet) > k ? octets.slice(0, -k) : octets;
  }
  return octets;
}
