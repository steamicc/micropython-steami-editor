// Copy of the files of the board before MicroPython is installed: the install
// erases the whole flash of the board, /flash included. Everything goes through
// the REPL of the board connection package (listerFichiers, lireFichier).
import { zipSync } from 'fflate';
import { ArretDemande, ErreurDelai } from '@steamicc/board-connection/repl';
import { TEXTES } from '../textes/fr.mjs';

// Names that lireFichier accepts at the root of /flash: simple names, without
// the working files of ecrireFichier (*.steami-tmp, *.steami-bak).
const NOM_LISIBLE = /^[A-Za-z0-9_.-]+$/;
const RESERVES = ['.steami-tmp', '.steami-bak'];

// A working file of ecrireFichier? FAT ignores the case.
export const estDeTravail = (nom) =>
  RESERVES.some((suffixe) => nom.toLowerCase().endsWith(suffixe));

// The file whose only copy is this backup, or null. The repair leaves none but
// when the board refuses it: it then shows, and nothing may replace the file.
export function seuleCopieDe(nom, liste) {
  const x = /^(.+)\.steami-bak$/i.exec(nom)?.[1];
  if (!x) return null;
  const present = liste.some((f) => !f.dossier && f.nom.toLowerCase() === x.toLowerCase());
  return present ? null : x;
}

export const visibles = (liste) =>
  liste.filter(({ nom }) => !estDeTravail(nom) || seuleCopieDe(nom, liste));

export function lisible(nom) {
  return NOM_LISIBLE.test(nom) && nom !== '.' && nom !== '..' && !estDeTravail(nom);
}

// Puts /flash back in order after a write cut short (board unplugged), as
// ecrireFichier does for the one file it writes: X.steami-bak without X is the
// only copy of X, and takes its name back; with X, which is then complete, it is
// out of date. X.steami-tmp never got its place: the project still has it.
// A folder named X is not a copy of the file: its X.steami-bak stays.
// The .steami-tmp go first: in a full folder, a name needs the room they take.
// What the board refuses stays as it is, and the rest is still repaired.
// Prints the names put back.
const CODE_REPARATION = `def _reparer():
    import os, json
    remis = []
    def genre(p):
        try:
            return os.stat(p)[0] & 0x4000 or 1
        except OSError:
            return 0
    noms = os.listdir('/flash')
    for suffixe in ('.steami-tmp', '.steami-bak'):
        for n in noms:
            x = n[:-11]
            if not x or n[-11:].lower() != suffixe:
                continue
            n = '/flash/' + n
            x = '/flash/' + x
            if genre(n) != 1:
                continue
            try:
                if suffixe == '.steami-tmp' or genre(x) == 1:
                    os.remove(n)
                elif not genre(x):
                    os.rename(n, x)
                    remis.append(x.split('/')[-1])
            except OSError:
                pass
    print(json.dumps(remis))
try:
    _reparer()
finally:
    del _reparer
`;
function nomsLus(sortie) {
  try {
    return JSON.parse(sortie);
  } catch {
    return []; // an error cut it short
  }
}
// As the commands of the package; repl.executer itself waits for ever.
const DELAI_REPARATION_MS = 10_000;

// Never an obstacle to what follows: an error of its code is ignored, for the
// files must still be listed and saved. Only a stop or a silent board ends it.
// The names put back go to repl.signalerRemis (replSuivi).
export async function reparer(repl) {
  let minuterie;
  let sortie = '';
  const surSortie = (texte) => {
    sortie += texte;
  };
  const delai = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => {
      repl.arreter().catch(() => {});
      rejeter(new ErreurDelai(TEXTES.carteSansReponse));
    }, DELAI_REPARATION_MS);
  });
  try {
    const { arrete } = await Promise.race([
      repl.executer(CODE_REPARATION, { interne: true, surSortie }),
      delai,
    ]);
    if (arrete) throw new ArretDemande();
    repl.signalerRemis?.(nomsLus(sortie));
  } finally {
    clearTimeout(minuterie);
  }
}

// The list of /flash, always read by this way: what it shows, compares or copies
// is then complete (or seuleCopieDe tells what is missing).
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
  for (const { nom, dossier } of visibles(await listerFlash(repl))) {
    if (dossier || !lisible(nom)) {
      ignores.push(nom);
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
