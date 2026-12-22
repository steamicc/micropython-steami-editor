// The names that a program reads and that nothing gives: neither the program, anywhere in its
// file, nor Python, nor the board. Over the analysis of portee.mjs. When in doubt, a name is
// known: a correct program is never reported.
//
// nomsInconnus(analyse, api, fichier) -> [{ nom, de, a }], in the order of the text, one for
//   each place where it is read; fichier: the name of the file.
// aideDuNom(analyse, api, nom) -> { aide, proposition }: what to write instead.
//   'module': time.sleep, of a module already imported; 'import': the line of the import;
//   'proche': a name of the program, or of Python, one letter away; null, null: nobody knows.
// nomAMontrer(analyse, api, fichier, montree) -> the one to show, as a mistake of
//   verification/diagnostic.mjs, or null. montree: the mistake shown until now, or null: its
//   name stays while it is unknown, though another one comes above it.
import { importables, membres, moduleDe } from './modele.mjs';
import { NATIFS } from './python.mjs';

// The start of the board (boot.py) imports them, in the same place as main.py.
const DU_DEMARRAGE = new Set(['machine', 'pyb']);
const FICHIER_DU_DEMARRAGE = 'main.py';
// They give names, or read those of the program, without writing them.
const CACHENT_LES_NOMS = /^(exec|execfile|globals|locals)$/;
// The types of the machine code (viper).
const TYPES_MACHINE = /^(ptr|ptr8|ptr16|ptr32|uint)$/;
const VALEURS = ['True', 'False', 'None'];
const LETTRES_MIN = 3;

const parentDe = ({ arbre }, position) => arbre.resolveInner(position, 1).parent;

function* portees(portee) {
  yield portee;
  for (const p of portee.dedans) yield* portees(p);
}

// The names given somewhere. x += 1 reads x, and gives nothing if it is alone.
function nomsDonnes(analyse) {
  const donnes = new Set();
  for (const { liaisons } of portees(analyse.portees)) {
    for (const [nom, places] of liaisons) {
      if (places.some((l) => parentDe(analyse, l.position)?.name !== 'UpdateStatement'))
        donnes.add(nom);
    }
  }
  return donnes;
}

// Those of the import *, or null when one of the modules is not known.
function nomsDesEtoiles(analyse, api) {
  const noms = new Set();
  for (const { etoiles } of portees(analyse.portees)) {
    for (const { module } of etoiles) {
      const connu = moduleDe(api, module);
      if (connu === null) return null;
      for (const { nom } of membres(api, connu, null)) noms.add(nom);
    }
  }
  return noms;
}

// Whether this node is a name that the program reads.
function estLu(noeud) {
  const { parent, nextSibling } = noeud;
  switch (parent.name) {
    case 'ImportStatement':
    case 'ScopeStatement': // global x
    case 'Decorator':
      return false;
    case 'ArgList': // f(x=1)
      return nextSibling?.name !== 'AssignOp';
    default:
      return true;
  }
}

// In a try that catches NameError: the program asks whether the name is there.
function estEssaye(analyse, noeud) {
  for (let n = noeud; n.parent; n = n.parent) {
    if (n.name !== 'Body' || n.parent.name !== 'TryStatement') continue;
    const essai = n.parent;
    if (n.from !== essai.getChild('Body').from) continue;
    const suite = analyse.texte.slice(n.to, essai.to);
    if (/\bexcept\b[^\n]*\bNameError\b/.test(suite)) return true;
  }
  return false;
}

export function nomsInconnus(analyse, api, fichier) {
  const donnes = nomsDonnes(analyse);
  const etoiles = nomsDesEtoiles(analyse, api);
  if (etoiles === null) return [];
  const inconnus = [];
  let caches = false;
  analyse.arbre.iterate({
    enter({ name, node }) {
      if (name !== 'VariableName') return;
      const nom = analyse.lire(node);
      caches ||= CACHENT_LES_NOMS.test(nom) && !donnes.has(nom);
      if (donnes.has(nom) || NATIFS.has(nom) || etoiles.has(nom) || !estLu(node)) return;
      if (fichier === FICHIER_DU_DEMARRAGE && DU_DEMARRAGE.has(nom)) return;
      if (TYPES_MACHINE.test(nom) || estEssaye(analyse, node)) return;
      inconnus.push({ nom, de: analyse.depuis(node.from), a: analyse.depuis(node.to) });
    },
  });
  return caches ? [] : inconnus;
}

// ---- The help.

// [name in the program, module] of import m and import m as n.
function modulesImportes(analyse, api) {
  const importes = [];
  for (const { liaisons } of portees(analyse.portees)) {
    for (const [nom, places] of liaisons) {
      for (const l of places) {
        if (parentDe(analyse, l.position)?.name !== 'ImportStatement') continue;
        const valeur = l.valeur(api);
        if (valeur?.genre === 'module') importes.push([nom, valeur.module]);
      }
    }
  }
  return importes;
}

// One letter more, less or changed, or two neighbours in the wrong order.
function aUneLettre(un, autre) {
  if (un.length > autre.length) return aUneLettre(autre, un);
  if (autre.length - un.length > 1) return false;
  let i = 0;
  while (i < un.length && un[i] === autre[i]) i += 1;
  if (un.length < autre.length) return un.slice(i) === autre.slice(i + 1);
  if (un.slice(i + 1) === autre.slice(i + 1)) return true;
  return un[i] === autre[i + 1] && un[i + 1] === autre[i] && un.slice(i + 2) === autre.slice(i + 2);
}

function nomProche(analyse, nom) {
  const connus = new Set([...nomsDonnes(analyse), ...NATIFS, ...VALEURS]);
  const candidats = [...connus].filter((n) => !n.startsWith('__') && n !== nom);
  const seul = (trouves) => (trouves.length === 1 ? trouves[0] : null);
  const memes = candidats.filter((n) => n.toLowerCase() === nom.toLowerCase());
  if (memes.length > 0) return seul(memes);
  return nom.length < LETTRES_MIN ? null : seul(candidats.filter((n) => aUneLettre(nom, n)));
}

export function aideDuNom(analyse, api, nom) {
  const a = (aide, proposition) => ({ aide, proposition });
  const deLaCarte = importables(api).find((i) => (i.nom ?? i.module) === nom);
  const importes = modulesImportes(analyse, api).filter(([, module]) =>
    membres(api, module, null).some((m) => m.nom === nom),
  );
  // Of two modules imported, the one that the completion would import.
  const [ici] = importes.find(([, m]) => m === deLaCarte?.module) ?? importes[0] ?? [];
  if (ici) return a('module', `${ici}.${nom}`);
  if (deLaCarte) {
    const { module } = deLaCarte;
    return a('import', deLaCarte.nom ? `from ${module} import ${nom}` : `import ${module}`);
  }
  const proche = nomProche(analyse, nom);
  return proche ? a('proche', proche) : a(null, null);
}

export function nomAMontrer(analyse, api, fichier, montree) {
  const inconnus = nomsInconnus(analyse, api, fichier);
  const deja = montree?.cause === 'nomInconnu' ? montree : null;
  const choisi =
    inconnus.find(({ nom, de }) => nom === deja?.detail && de === deja.de) ??
    inconnus.find(({ nom }) => nom === deja?.detail) ??
    inconnus[0];
  if (!choisi) return null;
  const { nom, de, a } = choisi;
  const ligne = analyse.texte.slice(0, analyse.vers(de)).split('\n').length;
  const aide = aideDuNom(analyse, api, nom);
  return { cause: 'nomInconnu', detail: nom, ...aide, de, a, ligne, ligneMoteur: null };
}
