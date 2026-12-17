// Copy of the files of the board before MicroPython is installed: the install
// erases the whole flash of the board, /flash included. Everything goes through
// the REPL of the board connection package (listerFichiers, lireFichier).
import { zipSync } from 'fflate';

// Names that lireFichier accepts at the root of /flash: simple names, without
// the working files of ecrireFichier (*.steami-tmp, *.steami-bak).
const NOM_LISIBLE = /^[A-Za-z0-9_.-]+$/;
const RESERVES = ['.steami-tmp', '.steami-bak'];

// A working file of ecrireFichier? FAT ignores the case.
export const estDeTravail = (nom) =>
  RESERVES.some((suffixe) => nom.toLowerCase().endsWith(suffixe));

// They repair themselves at the next write: the student has nothing to do with
// them.
export const visibles = (liste) => liste.filter(({ nom }) => !estDeTravail(nom));

export function lisible(nom) {
  return NOM_LISIBLE.test(nom) && nom !== '.' && nom !== '..' && !estDeTravail(nom);
}

// Reads the files at the root of /flash. Returns { fichiers: [{ nom, octets }],
// ignores: [names] }: folders and names the REPL refuses (spaces, accents) are
// left out and named, so that the student knows what the copy lacks.
// surEtape(name) is called before each file: a full flash takes a while to read.
// signal (AbortSignal): rejects with its reason, without reading the next file.
export async function lireFichiersCarte(repl, { surEtape = () => {}, signal } = {}) {
  const fichiers = [];
  const ignores = [];
  for (const { nom, dossier } of await repl.listerFichiers('/flash')) {
    if (dossier || !lisible(nom)) {
      if (!estDeTravail(nom)) ignores.push(nom);
      continue;
    }
    signal?.throwIfAborted();
    surEtape(nom);
    fichiers.push({ nom, octets: await repl.lireFichier(`/flash/${nom}`) });
  }
  signal?.throwIfAborted();
  return { fichiers, ignores };
}

// The files as a .zip, one entry per file.
export function zipFichiersCarte(fichiers) {
  const entrees = {};
  for (const { nom, octets } of fichiers) entrees[nom] = octets;
  return zipSync(entrees);
}
