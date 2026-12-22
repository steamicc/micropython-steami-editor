// Among the names that Pyright does not know, those to report. When in doubt, a name is known:
// a correct program is never reported. Pure.
import { analyserTexte } from '../reference/portee.mjs';

// The start of the board (boot.py) imports them, in the same place as main.py.
const DU_DEMARRAGE = new Set(['machine', 'pyb']);
const FICHIER_DU_DEMARRAGE = 'main.py';
// They give names, or read those of the program, without writing them.
const CACHENT_LES_NOMS = /^(exec|execfile|globals|locals)$/;
// The types of the machine code (viper) and const(), which the compiler knows without an import,
// and names of Python that the types of MicroPython forget.
const TOUJOURS_CONNUS = /^(ptr|ptr8|ptr16|ptr32|uint|const|NotImplemented|__\w+__)$/;

function* autourDe(noeud) {
  for (let n = noeud; n; n = n.parent) yield n;
}

// The errors that say that the name is not there. For a name alone, a bare except is too wide: it
// also hides mistakes.
const ATTRAPE = {
  nom: /\bexcept\b[^:]*\bNameError\b/,
  membre: /\bexcept\s*(:|[^:]*\b(AttributeError|Exception|BaseException)\b)/,
  import: /\bexcept\s*(:|[^:]*\b(ImportError|Exception|BaseException)\b)/,
};

// In a try that catches such an error, the program asks whether the name is there. The body of a
// function in assembler has the names of the assembler, and the compiler knows its decorator.
function estPermis({ texte, lire }, noeud, genre) {
  for (const n of autourDe(noeud)) {
    const { name, parent } = n;
    // MicroPython never reads a type: def f(x: "I2C") -> Bus.
    if (name === 'TypeDef') return true;
    if (name === 'Decorator') return /^@\s*micropython\b/.test(lire(n));
    if (name === 'Body' && parent.name === 'TryStatement') {
      const suite = texte.slice(n.to, parent.to);
      const essaye = n.from === parent.getChild('Body').from;
      if (essaye && ATTRAPE[genre].test(suite)) return true;
    }
    if (name === 'DecoratedStatement') {
      if (n.getChildren('Decorator').some((d) => /\basm_/.test(lire(d)))) return true;
    }
  }
  return false;
}

// Nobody knows what import *, or exec(), gives.
function donneDesNoms({ arbre, lire }) {
  let trouve = false;
  arbre.iterate({
    enter({ name, node }) {
      if (name === 'ImportStatement') trouve ||= node.getChild('*') !== null;
      if (name === 'VariableName') trouve ||= CACHENT_LES_NOMS.test(lire(node));
    },
  });
  return trouve;
}

// Pyright leaves out the branches of « if sys.version_info », that the board may take.
const SELON_LA_VERSION = /\b(version_info|TYPE_CHECKING)\b/;
function estCree({ portees }, nom) {
  const creer = (p) => p.liaisons.has(nom) || p.dedans.some(creer);
  return creer(portees);
}

// noms: [{ nom, de, a, genre }], positions in texte; genre: 'nom', 'membre' or 'import'; fichier: the name of the file.
export function nomsPermis(texte, noms, fichier) {
  if (noms.length === 0) return [];
  const analyse = analyserTexte(texte);
  if (donneDesNoms(analyse)) return [];
  const selonLaVersion = SELON_LA_VERSION.test(texte);
  return noms.filter(({ nom, de, genre }) => {
    if (selonLaVersion && estCree(analyse, nom)) return false;
    if (genre === 'nom') {
      if (TOUJOURS_CONNUS.test(nom)) return false;
      if (fichier === FICHIER_DU_DEMARRAGE && DU_DEMARRAGE.has(nom)) return false;
    }
    return !estPermis(analyse, analyse.arbre.resolveInner(analyse.vers(de), 1), genre);
  });
}
