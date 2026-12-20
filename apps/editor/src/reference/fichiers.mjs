// What a file of the project gives to the others, in the format of the API file: its
// classes, functions and constants, for the completion. Pure.
//
// moduleDuFichier(code) -> a module of the API, source 'projet'. A file being written can be
//   anything: what is not understood is left out. A name that starts with _ is private.
// apiDuProjet(api, fichiers, ouvert) -> api as a file of this project sees it. fichiers: [{ nom,
//   contenu }]; ouvert: the name of this file, which does not import itself.
import { apiSans } from './modele.mjs';
import { analyserTexte } from './portee.mjs';

const enfants = (noeud) => {
  const liste = [];
  for (let n = noeud?.firstChild; n; n = n.nextSibling) liste.push(n);
  return liste;
};
const estPublic = (nom) => !nom.startsWith('_');

// def f(a, b=3, *c, d=4) as the API file has it.
function lireParametres(noeud, lire) {
  const parametres = [];
  let etoile = '';
  let nommes = false;
  const tout = enfants(noeud.getChild('ParamList'));
  tout.forEach((n, i) => {
    if (n.name === '*' || n.name === '**') {
      etoile = n.name;
      nommes = true;
    } else if (n.name === ',') etoile = '';
    else if (n.name === 'VariableName' && tout[i - 1]?.name !== 'AssignOp') {
      const egal = tout.slice(i + 1, i + 3).find((m) => m.name !== 'TypeDef');
      const valeur = egal?.name === 'AssignOp' ? lire(egal.nextSibling ?? egal) : null;
      const nomme = nommes && !etoile;
      parametres.push([etoile + lire(n), valeur, ...(nomme ? [true] : [])]);
    }
  });
  return parametres;
}

// The statements of a block, with their decorators: [{ noeud, decorateurs }].
function enonces(bloc, lire) {
  return enfants(bloc).map((n) => {
    if (n.name !== 'DecoratedStatement') return { noeud: n, decorateurs: [] };
    const decorateurs = n.getChildren('Decorator').map((d) => lire(d).trim());
    return { noeud: n.lastChild, decorateurs };
  });
}

const nomDe = (noeud, lire) => {
  const nom = noeud.getChild('VariableName');
  return nom ? lire(nom) : '_';
};

// A = B = 3: [A, B]. Not self.a, nor a[0].
function ciblesDe(noeud, lire) {
  const tout = enfants(noeud);
  const dernier = tout.findLastIndex((n) => n.name === 'AssignOp');
  return tout
    .slice(0, Math.max(0, dernier))
    .filter((n) => n.name === 'VariableName')
    .map(lire)
    .filter(estPublic);
}

// self.x = … in a method: an object has x.
function attributsDe(methode, lire) {
  const soi = nomDe(methode.getChild('ParamList') ?? methode, lire);
  const trouves = [];
  methode.cursor().iterate(({ name, node }) => {
    if (name !== 'AssignStatement') return;
    for (const n of enfants(node)) {
      if (n.name === 'AssignOp') break;
      if (n.name !== 'MemberExpression' || lire(n.firstChild) !== soi) continue;
      const nom = n.getChild('PropertyName');
      if (nom && estPublic(lire(nom))) trouves.push(lire(nom));
    }
  });
  return trouves;
}

function lireClasse(noeud, lire, connues) {
  const classe = { init: [], methodes: {}, proprietes: [], constantes: [] };
  // What it has from the classes above it in the file.
  for (const n of enfants(noeud.getChild('ArgList'))) {
    const mere = n.name === 'VariableName' && connues.get(lire(n));
    if (!mere) continue;
    classe.init = mere.init;
    Object.assign(classe.methodes, mere.methodes);
    classe.proprietes.push(...mere.proprietes);
    classe.constantes.push(...mere.constantes);
  }
  const attributs = [];
  for (const { noeud: n, decorateurs } of enonces(noeud.getChild('Body'), lire)) {
    if (n.name === 'AssignStatement') classe.constantes.push(...ciblesDe(n, lire));
    if (n.name !== 'FunctionDefinition') continue;
    const nom = nomDe(n, lire);
    const parametres = lireParametres(n, lire);
    if (!decorateurs.includes('@staticmethod')) {
      parametres.shift();
      attributs.push(...attributsDe(n, lire));
    }
    if (nom === '__init__') classe.init = parametres;
    else if (!estPublic(nom) || decorateurs.some((d) => d.endsWith('.setter'))) continue;
    else if (decorateurs.includes('@property')) classe.proprietes.push(nom);
    else classe.methodes[nom] = parametres;
  }
  const uniques = (noms, sauf) =>
    [...new Set(noms)].filter((nom) => !Object.hasOwn(classe.methodes, nom) && !sauf.includes(nom));
  classe.proprietes = uniques([...classe.proprietes, ...attributs], []);
  classe.constantes = uniques(classe.constantes, classe.proprietes);
  return classe;
}

function lireModule(code) {
  const { arbre, lire } = analyserTexte(code);
  const classes = new Map();
  const fonctions = new Map();
  const constantes = [];
  for (const { noeud } of enonces(arbre.topNode, lire)) {
    const nom = /Definition$/.test(noeud.name) ? nomDe(noeud, lire) : null;
    if (noeud.name === 'ClassDefinition') classes.set(nom, lireClasse(noeud, lire, classes));
    else if (noeud.name === 'FunctionDefinition') fonctions.set(nom, lireParametres(noeud, lire));
    else if (noeud.name === 'AssignStatement') constantes.push(...ciblesDe(noeud, lire));
  }
  const publics = (table) => Object.fromEntries([...table].filter(([nom]) => estPublic(nom)));
  return {
    source: 'projet',
    classes: publics(classes),
    instances: {},
    fonctions: publics(fonctions),
    constantes: [...new Set(constantes)].filter((n) => !classes.has(n) && !fonctions.has(n)),
  };
}

export function moduleDuFichier(code) {
  try {
    return lireModule(code);
  } catch {
    return { source: 'projet', classes: {}, instances: {}, fonctions: {}, constantes: [] };
  }
}

// What import can name.
const MODULE = /^([A-Za-z_\u00a1-\uffff][\w\u00a1-\uffff]*)\.py$/;
const AU_DEMARRAGE = ['main.py', 'boot.py'];

export function apiDuProjet(api, fichiers, ouvert) {
  const sans = apiSans(
    api,
    fichiers.map((f) => f.nom),
  );
  const siens = fichiers
    .filter(({ nom }) => nom !== ouvert && !AU_DEMARRAGE.includes(nom) && MODULE.test(nom))
    .map(({ nom, contenu }) => [nom.match(MODULE)[1], moduleDuFichier(contenu)]);
  if (siens.length === 0) return sans;
  return { ...sans, modules: { ...sans.modules, ...Object.fromEntries(siens) } };
}
