// Encryption of shared copies. The slug (22 characters of the link) is the only
// secret: the service id and the AES key are both derived from it, so the
// service never sees the key.
//
// Copy format: 0x01 | nonce (12 bytes) | AES-256-GCM(content), the authenticated
// data being 0x01 | id (16 raw bytes). Web Crypto only: runs in browsers and Node.
// No import of the texts or of React: apps/partage/scripts uses this module.

export const LONGUEUR_SLUG = 22;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
// Largest multiple of 62 that fits in a byte: bytes from 248 are rejected so
// that every character stays equally likely.
const OCTET_MAX_EXCLU = 248;
const VERSION = 1;
const TAILLE_NONCE = 12;
const TAILLE_ETIQUETTE = 16;
const TAILLE_MIN_COPIE = 1 + TAILLE_NONCE + TAILLE_ETIQUETTE;

export class ErreurChiffrement extends Error {
  constructor(code) {
    super(code);
    this.name = 'ErreurChiffrement';
    this.code = code;
  }
}

export function tirerSlug(remplir = (o) => crypto.getRandomValues(o)) {
  let slug = '';
  const tirage = new Uint8Array(32);
  while (slug.length < LONGUEUR_SLUG) {
    remplir(tirage);
    for (const octet of tirage) {
      if (octet < OCTET_MAX_EXCLU && slug.length < LONGUEUR_SLUG) {
        slug += ALPHABET[octet % ALPHABET.length];
      }
    }
  }
  return slug;
}

export function slugValide(texte) {
  return typeof texte === 'string' && /^[A-Za-z0-9]{22}$/.test(texte);
}

const versHex = (octets) => Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('');

async function hkdf(slug, info, bits) {
  const matiere = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(slug),
    'HKDF',
    false,
    ['deriveBits'],
  );
  return crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: new TextEncoder().encode(info),
    },
    matiere,
    bits,
  );
}

async function deriverComplet(slug) {
  const id = new Uint8Array(await hkdf(slug, 'steami-partage-v1 id', 128));
  const brut = await hkdf(slug, 'steami-partage-v1 cle', 256);
  const cle = await crypto.subtle.importKey('raw', brut, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { id, cle };
}

export async function deriver(slug) {
  const { id, cle } = await deriverComplet(slug);
  return { id: versHex(id), cle };
}

function donneesAuthentifiees(idOctets) {
  return Uint8Array.of(VERSION, ...idOctets);
}

// `nonce` is for the tests only (fixed vector): a nonce used twice with the same slug
// would reveal both contents. Everywhere else, leave it out.
export async function chiffrer(
  slug,
  octets,
  nonce = crypto.getRandomValues(new Uint8Array(TAILLE_NONCE)),
) {
  if (nonce.length !== TAILLE_NONCE) throw new RangeError('nonce: 12 bytes expected');
  const { id: idOctets, cle } = await deriverComplet(slug);
  const chiffre = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: donneesAuthentifiees(idOctets) },
    cle,
    octets,
  );
  const copie = new Uint8Array(1 + TAILLE_NONCE + chiffre.byteLength);
  copie[0] = VERSION;
  copie.set(nonce, 1);
  copie.set(new Uint8Array(chiffre), 1 + TAILLE_NONCE);
  return copie;
}

// `copie`: a Uint8Array, or an ArrayBuffer (body of a response).
export async function dechiffrer(slug, copie) {
  const octets = ArrayBuffer.isView(copie) ? copie : new Uint8Array(copie);
  if (octets.length < TAILLE_MIN_COPIE) throw new ErreurChiffrement('illisible');
  if (octets[0] !== VERSION) throw new ErreurChiffrement('version');
  const { id: idOctets, cle } = await deriverComplet(slug);
  try {
    const clair = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: octets.slice(1, 1 + TAILLE_NONCE),
        additionalData: donneesAuthentifiees(idOctets),
      },
      cle,
      octets.slice(1 + TAILLE_NONCE),
    );
    return new Uint8Array(clair);
  } catch {
    throw new ErreurChiffrement('illisible');
  }
}

export function tirerJeton() {
  return versHex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function empreinte(jeton) {
  const condense = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jeton));
  return versHex(new Uint8Array(condense));
}
