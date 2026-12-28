// A Jacdac frame: CRC (2 bytes), size of the packets (1), flags (1), identifier of the module (8),
// then the packets, each with its size (1), its service (1), its command (2) and its data, filled
// up to a multiple of four. Pure functions, on any list of bytes.
export const EN_TETE = 12;
const TETE_DE_PAQUET = 4;

export function crc16(octets, debut = 0, fin = octets.length) {
  let c = 0xffff;
  for (let i = debut; i < fin; i++) {
    c ^= octets[i] << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

export const seize = (octets, i) => octets[i] | (octets[i + 1] << 8);

// Whole, with its CRC.
export const estJuste = (octets) =>
  octets.length >= EN_TETE + TETE_DE_PAQUET &&
  octets.length === EN_TETE + octets[2] &&
  seize(octets, 0) === crc16(octets, 2);

// The packets of a right frame: { index, commande, charge, rang }, rang that of its first byte.
export function paquets(octets) {
  const liste = [];
  for (let p = EN_TETE; p + TETE_DE_PAQUET <= octets.length;) {
    const donnees = p + TETE_DE_PAQUET;
    const fin = donnees + octets[p];
    if (fin > octets.length) break;
    const charge = octets.slice(donnees, fin);
    liste.push({ index: octets[p + 1], commande: seize(octets, p + 2), charge, rang: p });
    p = donnees + ((octets[p] + 3) & ~3);
  }
  return liste;
}

// The identifier in a frame, 16 hexa digits.
export const moduleDe = (octets) =>
  Array.from(octets.slice(4, EN_TETE), (octet) => octet.toString(16).padStart(2, '0')).join('');
