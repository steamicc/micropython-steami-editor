// Copy of the files of the board before MicroPython is installed: the install
// erases the whole flash of the board, /flash included. Everything goes through
// the REPL of the board connection package (listerFichiers, lireFichier).
import { unzipSync, zipSync } from 'fflate';
import { ArretDemande, ErreurDelai } from '@steamicc/board-connection/repl';
import { TEXTES } from '../textes/fr.mjs';

// Names that lireFichier accepts under /flash: simple segments, without
// the working files of ecrireFichier (*.steami-tmp, *.steami-bak).
const NOM_LISIBLE = /^[A-Za-z0-9_.-]+$/;
const RESERVES = ['.steami-tmp', '.steami-bak'];
const PARASITE = /^__MACOSX\//;
export const PROFONDEUR_MAX = 8;
export const NB_MAX_RESTAURATION = 200;
export const TAILLE_MAX_RESTAURATION = 2 * 1024 * 1024; // unpacked bytes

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

// A relative path under /flash (e.g. 'main.py', 'lib/wsen_pads/device.mpy'):
// every segment must be readable by the REPL, and nesting stays bounded.
export function lisibleChemin(chemin) {
  if (typeof chemin !== 'string' || !chemin || chemin.startsWith('/') || chemin.endsWith('/')) {
    return false;
  }
  const segments = chemin.split('/');
  if (segments.length > PROFONDEUR_MAX) return false;
  return segments.every((s) => lisible(s));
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

// Reads all readable files of /flash recursively (including /flash/lib and any
// nested folder up to PROFONDEUR_MAX). Returns { fichiers: [{ nom, octets }],
// ignores: [relative paths] }: names the REPL refuses (spaces, accents) or
// folders nested too deeply are left out and named.
// surEtape(path) is called before each file: a full flash takes a while to read.
// signal (AbortSignal): rejects with its reason, without reading the next file.
export async function lireFichiersCarte(repl, { surEtape = () => {}, signal } = {}) {
  const fichiers = [];
  const ignores = [];

  async function parcourir(prefixe, profondeur) {
    signal?.throwIfAborted();
    const liste =
      prefixe === '' ? await listerFlash(repl) : await repl.listerFichiers(`/flash/${prefixe}`);
    for (const { nom, dossier } of visibles(liste)) {
      const relatif = prefixe ? `${prefixe}/${nom}` : nom;
      if (!lisible(nom)) {
        ignores.push(relatif);
        continue;
      }
      if (dossier) {
        if (profondeur >= PROFONDEUR_MAX) {
          ignores.push(relatif);
          continue;
        }
        await parcourir(relatif, profondeur + 1);
        continue;
      }
      signal?.throwIfAborted();
      surEtape(relatif);
      fichiers.push({ nom: relatif, octets: await repl.lireFichier(`/flash/${relatif}`) });
    }
  }

  await parcourir('', 1);
  signal?.throwIfAborted();
  return { fichiers, ignores };
}

// The files as a .zip, one entry per file (relative path under /flash).
export function zipFichiersCarte(fichiers) {
  const entrees = {};
  for (const { nom, octets } of fichiers) entrees[nom] = octets;
  return zipSync(entrees);
}

// Reads a board backup .zip (produced by zipFichiersCarte): returns
// { fichiers: [{ nom, octets }], ignores: [names] }. Throws Error with a
// French message when the archive is unreadable, too large or holds nothing usable.
export function lireArchiveCarte(octets) {
  if (octets.length > 2 * TAILLE_MAX_RESTAURATION) {
    throw new Error(TEXTES.carteRestaurationTropGrosse);
  }
  let entrees = 0;
  let declare = 0;
  const ignores = [];
  let contenus;
  try {
    unzipSync(octets, {
      filter(f) {
        if (f.name.endsWith('/')) return false;
        entrees += 1;
        declare += f.originalSize;
        if (entrees > NB_MAX_RESTAURATION) throw new Error(TEXTES.carteRestaurationTropDeFichiers);
        if (declare > TAILLE_MAX_RESTAURATION) throw new Error(TEXTES.carteRestaurationTropGrosse);
        return false;
      },
    });
    contenus = unzipSync(octets, {
      filter(f) {
        if (f.name.endsWith('/')) return false;
        if (PARASITE.test(f.name)) return false;
        if (lisibleChemin(f.name)) return true;
        ignores.push(f.name);
        return false;
      },
    });
  } catch (e) {
    if (
      e instanceof Error &&
      (e.message === TEXTES.carteRestaurationTropGrosse ||
        e.message === TEXTES.carteRestaurationTropDeFichiers)
    ) {
      throw e;
    }
    throw new Error(TEXTES.fichierIllisible);
  }
  const total = Object.values(contenus).reduce((n, o) => n + o.length, 0);
  if (total > TAILLE_MAX_RESTAURATION) throw new Error(TEXTES.carteRestaurationTropGrosse);
  const fichiers = [];
  const vus = new Set();
  for (const [nom, donnees] of Object.entries(contenus)) {
    const cle = nom.toLowerCase();
    if (vus.has(cle)) {
      ignores.push(nom);
      continue;
    }
    vus.add(cle);
    fichiers.push({ nom, octets: donnees });
  }
  if (fichiers.length === 0) throw new Error(TEXTES.carteRestaurationVide);
  return { fichiers, ignores };
}

// Restores a backup onto /flash in two explicit phases:
// 1. ecrire: writes every file (creating parent folders under /flash);
// 2. verifier: lists each target folder and checks that every restored file
//    is present with its exact byte length.
export async function restaurerFichiersCarte(
  repl,
  fichiers,
  { surEtape = () => {}, continuer = () => true, signal } = {},
) {
  const ecrits = [];
  for (let i = 0; i < fichiers.length; i += 1) {
    const { nom, octets } = fichiers[i];
    if (!continuer()) throw new ArretDemande();
    signal?.throwIfAborted();
    surEtape({ phase: 'ecrire', nom, rang: i + 1, total: fichiers.length });
    await repl.ecrireFichier(`/flash/${nom}`, octets, { creerDossiers: true });
    ecrits.push({ nom, octets });
  }
  if (!continuer()) throw new ArretDemande();
  signal?.throwIfAborted();
  surEtape({ phase: 'verifier', total: ecrits.length });
  const dossiers = new Set(ecrits.map(({ nom }) => nom.split('/').slice(0, -1).join('/')));
  const trouves = new Map();
  for (const dossier of dossiers) {
    const chemin = dossier ? `/flash/${dossier}` : '/flash';
    const liste = await repl.listerFichiers(chemin);
    for (const entree of liste) {
      if (entree.dossier) continue;
      const relatif = dossier ? `${dossier}/${entree.nom}` : entree.nom;
      trouves.set(relatif.toLowerCase(), entree.taille);
    }
  }
  const restaures = [];
  const manquants = [];
  for (const { nom, octets } of ecrits) {
    if (trouves.get(nom.toLowerCase()) === octets.length) restaures.push(nom);
    else manquants.push(nom);
  }
  return { restaures, manquants };
}
