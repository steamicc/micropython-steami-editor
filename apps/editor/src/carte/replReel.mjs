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
import { creerPont } from './pont.mjs';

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

// fichiers: { path, from /flash or whole: text or bytes }, whose folders are made.
export async function ouvrirCarteReelle({ fichiers = {} } = {}) {
  const pont = creerPont((octet) => mp.replProcessChar(octet));
  const { emettre } = pont;
  const mp = await loadMicroPython({ linebuffer: false, stdout: emettre, stderr: emettre });
  const { FS } = mp;
  for (const dossier of ['/flash', '/ram', '/lib']) FS.mkdir(dossier);
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const chemin = nom.startsWith('/') ? nom : `/flash/${nom}`;
    FS.mkdirTree(chemin.slice(0, chemin.lastIndexOf('/')));
    FS.writeFile(chemin, contenu);
  }
  mp.runPython(PREPARATION);
  mp.replInit();

  return {
    commandes: pont.commandes,
    brancher: pont.brancher,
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
