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
// What a link may unpack to: a bomb of a few characters must not fill the memory.
export const TAILLE_MAX_DECOMPRESSE = 1024 * 1024;

export class ErreurPartage extends Error {
  constructor(message) {
    super(message);
    this.name = 'ErreurPartage';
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
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(texte)) throw new ErreurPartage(TEXTES.lienIllisible);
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
      throw new ErreurPartage(TEXTES.lienIllisible);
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

export async function encoderPartage(projet) {
  // A link the receiver would refuse is not made: same bounds as decoderPartage.
  if (!projetPartageable(projet)) throw new ErreurPartage(TEXTES.lienTropLong);
  const json = JSON.stringify({
    v: 1,
    nom: projet.nom,
    fichiers: projet.fichiers.map((f) => [f.nom, f.contenu]),
  });
  const compresse = await passerPar(
    new CompressionStream('deflate-raw'),
    new TextEncoder().encode(json),
  );
  return PREFIXE_FRAGMENT + versBase64Url(compresse);
}

// The fragment of an address (`#projet=...` or `projet=...`), or null when it
// is not a project link.
export function fragmentDeLien(hash) {
  const brut = String(hash ?? '').replace(/^#/, '');
  return brut.startsWith(PREFIXE_FRAGMENT) ? brut : null;
}

function fichiersValides(fichiers) {
  if (!Array.isArray(fichiers) || fichiers.length === 0 || fichiers.length > NB_MAX_FICHIERS) {
    return null;
  }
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
    if (total > TAILLE_MAX_PROJET) return null;
    if (estDemarrage(f[0])) ignores.push(f[0]);
    else sortie.push({ nom: f[0], contenu: f[1] });
  }
  // The editor always shows main.py first: a link without it gets an empty one.
  return { fichiers: avecMain(sortie), ignores };
}

export async function decoderPartage(fragment) {
  const brut = String(fragment ?? '').replace(/^#/, '');
  if (!brut.startsWith(PREFIXE_FRAGMENT)) throw new ErreurPartage(TEXTES.lienIllisible);
  // The editor never makes a link longer than the limit: a longer one was made
  // by hand, and is not worth unpacking.
  if (brut.length > 2 * LIMITE_LIEN) throw new ErreurPartage(TEXTES.lienIllisible);
  let donnees;
  try {
    const compresse = depuisBase64Url(brut.slice(PREFIXE_FRAGMENT.length));
    const octets = await passerPar(
      new DecompressionStream('deflate-raw'),
      compresse,
      TAILLE_MAX_DECOMPRESSE,
    );
    donnees = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(octets));
  } catch {
    throw new ErreurPartage(TEXTES.lienIllisible);
  }
  if (!donnees || typeof donnees !== 'object' || typeof donnees.v !== 'number') {
    throw new ErreurPartage(TEXTES.lienIllisible);
  }
  if (donnees.v !== 1) throw new ErreurPartage(TEXTES.lienVersionInconnue);
  const valides = fichiersValides(donnees.fichiers);
  const nom = typeof donnees.nom === 'string' ? donnees.nom.trim() : null;
  if (nom === null || nom.length > LONGUEUR_MAX_NOM || !valides) {
    throw new ErreurPartage(TEXTES.lienIllisible);
  }
  return { nom: nom || TEXTES.projetSansNom, ...valides };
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
