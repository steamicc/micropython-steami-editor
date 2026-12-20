// For the tests: the REPL of repl.mjs on a real MicroPython, the engine of the simulator
// in its npm package. Its raw REPL and its Python are those of the board; what differs:
// - raw paste is refused, as an older firmware does: the engine would wait for a keyboard;
// - /flash is not FAT: the case of the names counts. A rename over a file that exists is
//   refused, where the board replaces it: the scripts must never count on it;
// - there is much more memory, and sys.path has neither /flash nor /flash/lib;
// - an unplugged board keeps its variables and /ram;
// - there is no VfsLfs2: /ram is a plain folder, so its mounting is not run;
// - a program cannot be interrupted.
import { loadMicroPython } from '@micropython/micropython-webassembly-pyscript';
import { creerRepl } from '@steamicc/board-connection/repl';

const CTRL_A = 1;
const CTRL_D = 4;
const CTRL_E = 5;
const REFUS_RAW_PASTE = [0x52, 0];

// What the engine does in its own way, put back as on the board: the numbers of the
// errors that the scripts can meet (Emscripten has its own) and binascii, which is in
// Python here and wants bytes.
// plein: once set, no room. 28: a write fails after half of its bytes; 13: the file cannot
// be made, as FAT says when the folder has no room for its name.
const PREPARATION = `def _preparer_essai():
    import binascii, builtins, os
    def comme_la_carte(f):
        def g(*a):
            try:
                return f(*a)
            except OSError as e:
                raise OSError({44: 2, 20: 17, 31: 21}.get(e.errno, e.errno))
        return g
    for nom in ('ilistdir', 'listdir', 'mkdir', 'remove', 'rename', 'stat'):
        setattr(os, nom, comme_la_carte(getattr(os, nom)))
    rename = os.rename
    def rename_strict(a, b):
        try:
            os.stat(b)
        except OSError:
            return rename(a, b)
        raise OSError(17)
    os.rename = rename_strict
    a2b = binascii.a2b_base64
    binascii.a2b_base64 = lambda t: a2b(t.encode() if isinstance(t, str) else t)
    class Fichier:
        def __init__(self, f):
            self.f = f
        def __enter__(self):
            return self
        def __exit__(self, *a):
            self.f.close()
        def write(self, octets):
            if os.plein:
                self.f.write(octets[:len(octets) // 2])
                raise OSError(os.plein)
            return self.f.write(octets)
    ouvrir = comme_la_carte(open)
    def open_essai(chemin, mode='r'):
        if os.plein == 13 and mode[0] != 'r':
            raise OSError(13)
        f = ouvrir(chemin, mode)
        return f if mode[0] == 'r' else Fichier(f)
    os.plein = 0
    builtins.open = open_essai
_preparer_essai()
del _preparer_essai
`;

// fichiers: { path: text or bytes }, whose folders are made.
export async function ouvrirCarteReelle({ fichiers = {} } = {}) {
  let sortie = [];
  const garder = (octets) => sortie.push(...octets);
  const mp = await loadMicroPython({ linebuffer: false, stdout: garder, stderr: garder });
  const { FS } = mp;
  for (const dossier of ['/flash', '/ram', '/lib']) FS.mkdir(dossier);
  for (const [chemin, contenu] of Object.entries(fichiers)) {
    FS.mkdirTree(chemin.slice(0, chemin.lastIndexOf('/')));
    FS.writeFile(chemin, contenu);
  }
  mp.runPython(PREPARATION);
  mp.replInit();

  const commandes = [];
  let ligne = [];
  let brut = false;

  // One byte for the board, as the port gives it.
  function traiter(octet) {
    if (brut && ligne.length === 0 && octet === CTRL_E) {
      ligne.push(octet);
      return;
    }
    if (ligne[0] === CTRL_E) {
      ligne.push(octet);
      if (ligne.length < 3) return;
      ligne = [];
      garder(REFUS_RAW_PASTE);
      return;
    }
    if (octet === CTRL_A) brut = true;
    else if (octet === 2) brut = false;
    if (brut && octet === CTRL_D) {
      commandes.push(new TextDecoder().decode(Uint8Array.from(ligne)));
      ligne = [];
    } else if (octet < 5) ligne = [];
    else if (brut) ligne.push(octet);
    mp.replProcessChar(octet);
  }

  return {
    // The code of every command that was run.
    commandes,
    // A connection to the board. couperAvant: the board is unplugged when the command of
    // this rank (from 0) is about to run.
    brancher({ couperAvant = Infinity, ...options } = {}) {
      const ecouteurs = new Set();
      const debut = commandes.length;
      let branchee = true;
      return creerRepl({
        ecouter(fn) {
          ecouteurs.add(fn);
          return () => ecouteurs.delete(fn);
        },
        async ecrire(octets) {
          for (const octet of octets) {
            const lance = brut && octet === CTRL_D;
            if (lance && commandes.length - debut === couperAvant) branchee = false;
            if (!branchee) throw new Error('unplugged');
            traiter(octet);
          }
          if (!sortie.length) return;
          const recu = Uint8Array.from(sortie);
          sortie = [];
          setImmediate(() => {
            for (const fn of [...ecouteurs]) fn(recu);
          });
        },
        attendre: () => new Promise((resoudre) => setImmediate(resoudre)),
        ...options,
      });
    },
    // What /flash holds: { path from /flash: bytes }, the folders with null.
    contenu(dossier = '/flash') {
      const trouve = {};
      for (const nom of FS.readdir(dossier)) {
        if (nom === '.' || nom === '..') continue;
        const chemin = `${dossier}/${nom}`;
        const estDossier = FS.isDir(FS.stat(chemin).mode);
        trouve[chemin.replace('/flash/', '')] = estDossier ? null : FS.readFile(chemin);
        if (estDossier) Object.assign(trouve, this.contenu(chemin));
      }
      return trouve;
    },
    // erreur: the number of the OSError (28 or 13, see plein above), 0 for none.
    remplir(erreur = 28) {
      mp.runPython(`import os\nos.plein = ${erreur}\ndel os`);
    },
    // The global names, for what a script leaves behind.
    noms() {
      mp.runPython("_noms = __import__('json').dumps(sorted(globals()))");
      const noms = JSON.parse(mp.globals.get('_noms'));
      mp.runPython('del _noms');
      return noms;
    },
  };
}
