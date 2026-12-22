// The messages of steami.Radio, as radio_msg.py of micropython-steami-lib writes them: a text,
// or a name with an integer, a float or a text, cut into frames that each hold in one BLE
// advertisement. A frame, the manufacturer data of the advertisement:
//   [0] MARQUE  [1] group  [2..3] sender, little-endian  [4] number of the message
//   [5] (rank << 4) | total  [6] kind (GENRES)  [7..] a piece of the body, MORCEAU bytes at most
// The body: UTF-8, the text, or the name, a NUL byte and the value as text.
export const GENRES = Object.freeze({ texte: 0, entier: 1, decimal: 2, texteNomme: 3 });
export const CORPS_MAX = 128;

const MARQUE = 0x03;
const ENTETE = 7;
const MORCEAU = 22;
const FABRICANT = 0xff; // AD type of the manufacturer data

const encodeur = new TextEncoder();

// printf('%g') of C, as MicroPython writes a float: 6 digits, without useless zeros.
export function ecrireDecimal(nombre) {
  if (nombre === 0) return Object.is(nombre, -0) ? '-0' : '0';
  const [mantisse, puissance] = nombre.toExponential(5).split('e');
  const n = Number(puissance);
  const sansZeros = (texte) => (texte.includes('.') ? texte.replace(/\.?0+$/, '') : texte);
  if (n >= -4 && n < 6) return sansZeros(nombre.toFixed(5 - n));
  return `${sansZeros(mantisse)}e${n < 0 ? '-' : '+'}${String(Math.abs(n)).padStart(2, '0')}`;
}

// The body of a message (bytes). nom: null for GENRES.texte. valeur: a text, a number, or a
// BigInt for a large integer.
export function corpsDe(genre, nom, valeur) {
  if (genre === GENRES.texte) return encodeur.encode(valeur);
  if (nom.includes('\0')) throw new RangeError('name without NUL expected');
  if (genre === GENRES.decimal && !Number.isFinite(valeur)) {
    throw new RangeError('finite number expected');
  }
  return encodeur.encode(`${nom}\0${genre === GENRES.decimal ? ecrireDecimal(valeur) : valeur}`);
}

const decodeur = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function lireEntier(texte) {
  if (!/^\s*[+-]?\d+\s*$/.test(texte)) return null;
  const nombre = Number(texte);
  return Number.isSafeInteger(nombre) ? nombre : BigInt(texte.trim().replace(/^\+/, ''));
}

function lireDecimal(texte) {
  if (!/^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(texte)) return null;
  const nombre = Number(texte);
  return Number.isFinite(nombre) ? nombre : null;
}

// { nom, valeur } of a body, nom null for GENRES.texte. It comes from the air: null when it is
// malformed.
export function lireCorps(genre, corps) {
  try {
    if (genre === GENRES.texte) return { nom: null, valeur: decodeur.decode(corps) };
    const fin = corps.indexOf(0);
    if (fin < 0) return null;
    const nom = decodeur.decode(corps.subarray(0, fin));
    const texte = decodeur.decode(corps.subarray(fin + 1));
    if (genre === GENRES.texteNomme) return { nom, valeur: texte };
    const lire = { [GENRES.entier]: lireEntier, [GENRES.decimal]: lireDecimal }[genre];
    const valeur = lire?.(texte) ?? null;
    return valeur === null ? null : { nom, valeur };
  } catch {
    return null;
  }
}

// The frames of a message. corps: CORPS_MAX bytes at most.
export function encoder({ groupe, expediteur, numero, genre, corps }) {
  if (corps.length > CORPS_MAX) throw new RangeError(`${corps.length} bytes, ${CORPS_MAX} at most`);
  const total = Math.max(1, Math.ceil(corps.length / MORCEAU));
  return Array.from({ length: total }, (_, i) =>
    Uint8Array.of(
      ...[MARQUE, groupe, expediteur & 0xff, expediteur >> 8, numero, (i << 4) | total, genre],
      ...corps.subarray(i * MORCEAU, (i + 1) * MORCEAU),
    ),
  );
}

// A frame as an advertisement, and back: null for another advertisement (that of a name and a
// value, of steami.Radio.advertise(), has not the mark).
export const annonceDe = (trame) => Uint8Array.of(trame.length + 1, FABRICANT, ...trame);
export function trameDans(annonce) {
  for (let i = 0; i + 1 < annonce.length && annonce[i] > 0; i += 1 + annonce[i]) {
    if (annonce[i + 1] !== FABRICANT) continue;
    const trame = annonce.subarray(i + 2, i + 1 + annonce[i]);
    return trame.length >= ENTETE && trame[0] === MARQUE ? trame : null;
  }
  return null;
}

// Puts the frames back together, whatever their order. A message is known by its sender and
// its number: given once, and one left incomplete is forgotten after memoireMs.
export function creerAssembleur(memoireMs = 10_000) {
  const ouverts = new Map(); // key -> { debut, groupe, genre, morceaux, reste }
  const finis = new Map(); // key -> when it was complete

  return {
    // { groupe, expediteur, numero, genre, corps } when the frame, heard at maintenant (ms),
    // completes a message, else null.
    ajouter(trame, maintenant) {
      for (const [cle, { debut }] of ouverts) {
        if (maintenant - debut > memoireMs) ouverts.delete(cle);
      }
      for (const [cle, fin] of finis) if (maintenant - fin > memoireMs) finis.delete(cle);
      if (trame.length < ENTETE || trame[0] !== MARQUE) return null;
      const [, groupe, bas, haut, numero, rangs, genre] = trame;
      const total = rangs & 0x0f;
      const rang = rangs >> 4;
      if (rang >= total || genre > GENRES.texteNomme) return null;
      const expediteur = bas | (haut << 8);
      const cle = `${expediteur}/${numero}`;
      if (finis.has(cle)) return null;
      if (!ouverts.has(cle)) {
        const morceaux = Array(total).fill(null);
        ouverts.set(cle, { debut: maintenant, groupe, genre, morceaux, reste: total });
      }
      const message = ouverts.get(cle);
      const { morceaux } = message;
      if (message.groupe !== groupe || message.genre !== genre || morceaux.length !== total) {
        return null;
      }
      if (morceaux[rang]) return null;
      morceaux[rang] = trame.slice(ENTETE);
      message.reste -= 1;
      if (message.reste > 0) return null;
      ouverts.delete(cle);
      finis.set(cle, maintenant);
      const corps = Uint8Array.from(morceaux.flatMap((m) => [...m]));
      return { groupe, expediteur, numero, genre, corps };
    },
  };
}
