// Among the names that the checker does not know, those to report. When in doubt, a name is known:
// a correct program is never reported. Pure.
import { cacheDesNoms } from '../reference/cacheDesNoms.mjs';
import { connuSansImport } from '../reference/nomsDeLaCarte.mjs';
import { analyserTexte } from '../reference/portee.mjs';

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

// The checker leaves out the branches of « if sys.version_info », that the board may take.
const SELON_LA_VERSION = /\b(version_info|TYPE_CHECKING)\b/;
function estCree({ portees }, nom) {
  const creer = (p) => p.liaisons.has(nom) || p.dedans.some(creer);
  return creer(portees);
}

// The modules that the program asks about, hasattr(time, 'time_ns') or getattr(time, 'x', None): it
// also runs where they have other names. -> { parNom, demandes }: name in the program -> [module];
// the modules asked about.
function modulesDemandes({ arbre, lire }) {
  const parNom = new Map();
  const noter = (nom, module) => parNom.set(nom, [...(parNom.get(nom) ?? []), module]);
  const cites = [];
  arbre.iterate({
    enter({ name, node }) {
      if (name === 'ImportStatement') {
        const [, liste] = /^import\s+([^]*)$/.exec(lire(node).replaceAll('\\', ' ')) ?? [];
        for (const un of liste?.split(',') ?? []) {
          const [module, , alias] = un.trim().split(/\s+/);
          noter(alias ?? module, module);
          // import steami.radio gives steami too.
          if (!alias && module.includes('.')) noter(module.split('.')[0], module.split('.')[0]);
        }
      } else if (name === 'CallExpression') {
        const fonction = lire(node.firstChild);
        const recus = node.getChild('ArgList');
        if (!recus || !/^(has|get)attr$/.test(fonction)) return;
        // With a value for when the name is not there: getattr(time, 'x', None).
        const defaut = recus.getChildren(',')[1]?.nextSibling;
        if (fonction === 'hasattr' || (defaut && defaut.name !== ')'))
          cites.push(lire(sansParentheses(recus.firstChild.nextSibling)));
      }
    },
  });
  return { parNom, demandes: new Set(cites.flatMap((nom) => parNom.get(nom) ?? [])) };
}

function sansParentheses(noeud) {
  let n = noeud;
  while (n?.name === 'ParenthesizedExpression') n = n.firstChild.nextSibling;
  return n ?? noeud;
}

function estDemande({ lire }, { parent }, genre, { parNom, demandes }) {
  if (demandes.size === 0 || genre === 'nom' || !parent) return false;
  if (genre === 'import') return demandes.has(/^from\s+([\w.]+)/.exec(lire(parent))?.[1]);
  const modules = parNom.get(lire(sansParentheses(parent.firstChild)));
  return modules?.some((m) => demandes.has(m)) ?? false;
}

// noms: [{ nom, de, a, genre }], positions in texte; genre: 'nom', 'membre' or 'import'; fichier: the name of the file.
export function nomsPermis(texte, noms, fichier) {
  if (noms.length === 0) return [];
  const analyse = analyserTexte(texte);
  if (cacheDesNoms(analyse).noms) return [];
  const modules = modulesDemandes(analyse);
  const selonLaVersion = SELON_LA_VERSION.test(texte);
  return noms.filter(({ nom, de, genre }) => {
    if (selonLaVersion && estCree(analyse, nom)) return false;
    if (genre === 'nom' && connuSansImport(nom, fichier)) return false;
    const noeud = analyse.arbre.resolveInner(analyse.vers(de), 1);
    return !estPermis(analyse, noeud, genre) && !estDemande(analyse, noeud, genre, modules);
  });
}
