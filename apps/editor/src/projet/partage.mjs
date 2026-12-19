// Share a project by link: the project goes into the fragment of the address
// (#projet=...), as JSON compressed with deflate-raw, then base64url. Nothing
// is sent to a server.
//
// Fragment format: `projet=<base64url>` of
// deflate-raw(JSON { v: 1, nom, fichiers: [[nom, contenu], ...] }).
import { TEXTES } from '../textes/fr.mjs';
import {
  avecMain,
  avecSuffixe,
  LONGUEUR_MAX_NOM,
  NB_MAX_FICHIERS,
  estDemarrage,
  nomDeCarteValide,
  projetPartageable,
  TAILLE_MAX_PROJET,
} from './projet.mjs';

export const PREFIXE_FRAGMENT = 'projet=';
// Longest fragment (in characters) offered as a link: beyond it, browsers,
// mail clients and chats start to cut addresses.
export const LIMITE_LIEN = 8000;
// What a link or a shared copy may unpack to: a bomb of a few characters must
// not fill the memory. It is also the largest project JSON (UTF-8 bytes), the
// same when sending and when opening.
export const TAILLE_MAX_DECOMPRESSE = 1024 * 1024;
// A short link of a shared copy: `#p=<slug>` (see partage/lien.mjs).
export const PREFIXE_COURT = 'p=';

const illisible = () => new ErreurPartage(TEXTES.lienIllisible, 'illisible');
// A long link says the same for both: the editor makes none that is too large.
const tropGrand = () => new ErreurPartage(TEXTES.lienIllisible, 'trop-grand');
const nonPartageable = () => new ErreurPartage(TEXTES.lienTropLong, 'trop-grand');

export class ErreurPartage extends Error {
  // code: 'illisible' | 'trop-grand' | 'version'
  constructor(message, code) {
    super(message);
    this.name = 'ErreurPartage';
    this.code = code;
  }
}

function versBase64Url(octets) {
  let binaire = '';
  for (let i = 0; i < octets.length; i += 0x8000) {
    binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  }
  return btoa(binaire).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function depuisBase64Url(texte) {
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(texte)) throw illisible();
  const binaire = atob(texte.replace(/=+$/, '').replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binaire, (c) => c.charCodeAt(0));
}

async function passerPar(flux, octets, limite = Infinity) {
  const lecteur = new Blob([octets]).stream().pipeThrough(flux).getReader();
  const morceaux = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      lecteur.cancel().catch(() => {});
      throw tropGrand();
    }
    morceaux.push(value);
  }
  const sortie = new Uint8Array(total);
  let pos = 0;
  for (const m of morceaux) {
    sortie.set(m, pos);
    pos += m.length;
  }
  return sortie;
}

// The compressed form of a project, shared by the long links (`#projet=`) and
// the encrypted copies: deflate-raw of the JSON v1. It is refused here whatever
// the receiver would refuse when opening: bounds on the JSON itself, in bytes
// (accents, emoji and escaped line breaks weigh more than a character).
export async function compresserProjet(projet) {
  if (!projetPartageable(projet)) throw nonPartageable();
  const json = new TextEncoder().encode(
    JSON.stringify({
      v: 1,
      nom: projet.nom,
      fichiers: projet.fichiers.map((f) => [f.nom, f.contenu]),
    }),
  );
  if (json.length > TAILLE_MAX_DECOMPRESSE) throw nonPartageable();
  return passerPar(new CompressionStream('deflate-raw'), json);
}

export async function encoderPartage(projet) {
  return PREFIXE_FRAGMENT + versBase64Url(await compresserProjet(projet));
}

// True for the fragment of any share link: `#projet=` (the project is in the
// address) or `#p=` (a short link to an encrypted copy).
export function estLien(hash) {
  const brut = String(hash ?? '').replace(/^#/, '');
  return brut.startsWith(PREFIXE_FRAGMENT) || brut.startsWith(PREFIXE_COURT);
}

// The fragment of an address (`#projet=...` or `projet=...`), or null when it
// is not a project link.
export function fragmentDeLien(hash) {
  const brut = String(hash ?? '').replace(/^#/, '');
  return brut.startsWith(PREFIXE_FRAGMENT) ? brut : null;
}

// Null when the list is malformed; raises ErreurPartage when it is too large.
function fichiersValides(fichiers) {
  if (!Array.isArray(fichiers) || fichiers.length === 0) return null;
  if (fichiers.length > NB_MAX_FICHIERS) throw tropGrand();
  const sortie = [];
  // boot.py is left out (see estDemarrage), and listed: the rest still opens.
  const ignores = [];
  const vus = new Set();
  let total = 0;
  for (const f of fichiers) {
    if (!Array.isArray(f) || typeof f[0] !== 'string' || typeof f[1] !== 'string') return null;
    // Names come from a link: the same rule as for a project of the editor, which
    // may hold a file opened from the board (duplicates are looked for here, in a
    // Set, case-insensitively).
    const nomValide = nomDeCarteValide(f[0]) || estDemarrage(f[0]);
    if (!nomValide || vus.has(f[0].toLowerCase())) return null;
    vus.add(f[0].toLowerCase());
    total += f[1].length;
    if (total > TAILLE_MAX_PROJET) throw tropGrand();
    if (estDemarrage(f[0])) ignores.push(f[0]);
    else sortie.push({ nom: f[0], contenu: f[1] });
  }
  // The editor always shows main.py first: a link without it gets an empty one.
  return { fichiers: avecMain(sortie), ignores };
}

// Reads a compressed project: { nom, fichiers, ignores }. The size is bounded
// while unpacking, not after. Raises ErreurPartage.
export async function lireProjetCompresse(octets) {
  let donnees;
  try {
    const clair = await passerPar(
      new DecompressionStream('deflate-raw'),
      octets,
      TAILLE_MAX_DECOMPRESSE,
    );
    donnees = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(clair));
  } catch (e) {
    throw e instanceof ErreurPartage ? e : illisible();
  }
  if (!donnees || typeof donnees !== 'object' || typeof donnees.v !== 'number') {
    throw illisible();
  }
  if (donnees.v !== 1) throw new ErreurPartage(TEXTES.lienVersionInconnue, 'version');
  const valides = fichiersValides(donnees.fichiers);
  const nom = typeof donnees.nom === 'string' ? donnees.nom.trim() : null;
  if (nom === null || nom.length > LONGUEUR_MAX_NOM || !valides) {
    throw illisible();
  }
  return { nom: nom || TEXTES.projetSansNom, ...valides };
}

export async function decoderPartage(fragment) {
  const brut = String(fragment ?? '').replace(/^#/, '');
  if (!brut.startsWith(PREFIXE_FRAGMENT)) throw illisible();
  // The editor never makes a link longer than the limit: a longer one was made
  // by hand, and is not worth unpacking.
  if (brut.length > 2 * LIMITE_LIEN) throw illisible();
  let compresse;
  try {
    compresse = depuisBase64Url(brut.slice(PREFIXE_FRAGMENT.length));
  } catch {
    throw illisible();
  }
  return lireProjetCompresse(compresse);
}

// Removes the fragment from the address bar, without reloading or adding to
// the history.
export function retirerFragment(location = globalThis.location, history = globalThis.history) {
  if (!location?.hash) return;
  history.replaceState(history.state, '', location.pathname + location.search);
}

// Reads the share link of the address, if any, and removes it at once. The
// answer settles with { projet: { nom, fichiers }, ignores: [names left out] },
// { erreur: message } or null (no link). It never rejects.
export function lireLienDeAdresse(location = globalThis.location, history = globalThis.history) {
  const fragment = fragmentDeLien(location?.hash);
  if (!fragment) return Promise.resolve(null);
  retirerFragment(location, history);
  return decoderPartage(fragment).then(
    ({ nom, fichiers, ignores }) => ({
      projet: { nom: avecSuffixe(nom, TEXTES.suffixePartage), fichiers },
      ignores,
    }),
    (e) => ({ erreur: e instanceof ErreurPartage ? e.message : TEXTES.lienIllisible }),
  );
}
