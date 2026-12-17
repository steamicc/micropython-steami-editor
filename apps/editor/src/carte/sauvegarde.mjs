// Copy of the files of the board before MicroPython is installed: the install
// erases the whole flash of the board, /flash included. Everything goes through
// the REPL of the board connection package (listerFichiers, lireFichier).
import { zipSync } from 'fflate';
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { ArretDemande, ErreurDelai } from '@steamicc/board-connection/repl';
import { TEXTES } from '../textes/fr.mjs';

// Names that lireFichier accepts at the root of /flash: simple names, without
// the working files of ecrireFichier (*.steami-tmp, *.steami-bak).
const NOM_LISIBLE = /^[A-Za-z0-9_.-]+$/;
const RESERVES = ['.steami-tmp', '.steami-bak'];

// A working file of ecrireFichier? FAT ignores the case.
export const estDeTravail = (nom) =>
  RESERVES.some((suffixe) => nom.toLowerCase().endsWith(suffixe));

// Once repaired, none is left but on purpose (see CODE_REPARATION).
export const visibles = (liste) => liste.filter(({ nom }) => !estDeTravail(nom));

export function lisible(nom) {
  return NOM_LISIBLE.test(nom) && nom !== '.' && nom !== '..' && !estDeTravail(nom);
}

// Puts /flash back in order after a write cut short (board unplugged), as
// ecrireFichier does for the one file it writes: X.steami-bak without X is the
// only copy of X, and takes its name back; with X, which is then complete, it is
// out of date. X.steami-tmp never got its place: the project still has it.
// A folder named X is not a copy of the file: its X.steami-bak stays.
const CODE_REPARATION = `def _reparer():
    import os
    def genre(p):
        try:
            return os.stat(p)[0] & 0x4000 or 1
        except OSError:
            return 0
    noms = os.listdir('/flash')
    for suffixe in ('.steami-bak', '.steami-tmp'):
        for n in noms:
            x = n[:-11]
            if not x or n[-11:].lower() != suffixe:
                continue
            n = '/flash/' + n
            x = '/flash/' + x
            if genre(n) != 1:
                continue
            if suffixe == '.steami-tmp' or genre(x) == 1:
                os.remove(n)
            elif not genre(x):
                os.rename(n, x)
_reparer()
del _reparer
`;
// As the commands of the package; repl.executer itself waits for ever.
const DELAI_REPARATION_MS = 10_000;

export async function reparer(repl) {
  let minuterie;
  const delai = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => {
      repl.arreter().catch(() => {});
      rejeter(new ErreurDelai(TEXTES.carteSansReponse));
    }, DELAI_REPARATION_MS);
  });
  try {
    const { erreur, arrete } = await Promise.race([
      repl.executer(CODE_REPARATION, { interne: true }),
      delai,
    ]);
    if (arrete) throw new ArretDemande();
    if (erreur)
      throw new ErreurLecteur(TEXTES.carteReparation(erreur.trim().split(/\r?\n/).at(-1)));
  } finally {
    clearTimeout(minuterie);
  }
}

// The list of /flash, always read by this way: what it shows, compares or copies
// is then complete.
export async function listerFlash(repl) {
  await reparer(repl);
  return repl.listerFichiers('/flash');
}

// Reads the files at the root of /flash. Returns { fichiers: [{ nom, octets }],
// ignores: [names] }: folders and names the REPL refuses (spaces, accents) are
// left out and named, so that the student knows what the copy lacks.
// surEtape(name) is called before each file: a full flash takes a while to read.
// signal (AbortSignal): rejects with its reason, without reading the next file.
export async function lireFichiersCarte(repl, { surEtape = () => {}, signal } = {}) {
  const fichiers = [];
  const ignores = [];
  for (const { nom, dossier } of await listerFlash(repl)) {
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
