// What a file of the project gives to the others, in the format of the API file: its
// classes, functions and constants, for the completion. Pure.
//
// moduleDuFichier(code) -> a module of the API, source 'projet'. A file being written can be
//   anything: what is not understood is left out. A name that starts with _ is private.
// apiDuProjet(api, fichiers, ouvert) -> api as a file of this project sees it. fichiers: [{ nom,
//   contenu }]; ouvert: the name of this file, which does not import itself.
import { ciblesDe, enonces, lireClasse, lireParametres, meresDe, nomDe } from './classes.mjs';
import { apiSans } from './modele.mjs';
import { analyserTexte } from './portee.mjs';

const estPublic = (nom) => !nom.startsWith('_');

// A class as the other files see it: without its private names.
function classePublique({ init, methodes, proprietes, constantes, prives }) {
  const garder = (noms) => noms.filter((nom) => !prives.includes(nom));
  return {
    init,
    methodes: Object.fromEntries(garder(Object.keys(methodes)).map((nom) => [nom, methodes[nom]])),
    proprietes: garder(proprietes),
    constantes: garder(constantes),
  };
}

function lireModule(code) {
  const analyse = analyserTexte(code);
  const { arbre, lire } = analyse;
  const classes = new Map();
  const fonctions = new Map();
  const constantes = [];
  for (const { noeud } of enonces(arbre.topNode, lire)) {
    const nom = /Definition$/.test(noeud.name) ? nomDe(noeud, lire) : null;
    if (noeud.name === 'ClassDefinition') {
      const dessus = meresDe(noeud).flatMap((n) => classes.get(lire(n)) ?? []);
      classes.set(nom, lireClasse(analyse, noeud, dessus));
    } else if (noeud.name === 'FunctionDefinition') fonctions.set(nom, lireParametres(noeud, lire));
    else if (noeud.name === 'AssignStatement') constantes.push(...ciblesDe(noeud, lire));
  }
  const publics = (table, lu = (v) => v) =>
    Object.fromEntries([...table].filter(([n]) => estPublic(n)).map(([n, v]) => [n, lu(v)]));
  return {
    source: 'projet',
    classes: publics(classes, classePublique),
    instances: {},
    fonctions: publics(fonctions),
    constantes: [...new Set(constantes)].filter(
      (n) => estPublic(n) && !classes.has(n) && !fonctions.has(n),
    ),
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
