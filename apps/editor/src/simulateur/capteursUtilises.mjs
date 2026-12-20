// The sensors of the simulator that a program uses, whose settings come first. Loaded
// apart from the page, with the reading of Python that the help on the code uses.
import { noeuds } from '../reference/programme.mjs';
import { analyserTexte, resultatDe } from '../reference/portee.mjs';
import { estPython } from '../projet/projet.mjs';
import { CAPTEURS } from './capteurs.mjs';

const classe = { init: [], methodes: {}, proprietes: [], constantes: [] };
// What portee.mjs has to know of the library: these classes.
const API = {
  modules: {
    steami: {
      classes: Object.fromEntries(CAPTEURS.flatMap((c) => c.classes).map((n) => [n, classe])),
      instances: {},
      fonctions: {},
      constantes: [],
    },
  },
};

const estNom = (n) => n.name === 'VariableName' || n.name === 'MemberExpression';

const toutes = (portee) => [portee, ...portee.dedans.flatMap(toutes)];

function classesNommees(contenu) {
  const analyse = analyserTexte(contenu);
  const valeurs = [
    ...toutes(analyse.portees).flatMap((p) =>
      [...p.liaisons.values()].flat().map((liaison) => liaison.valeur(API, {})),
    ),
    ...noeuds(analyse.arbre.topNode, estNom).map((n) => resultatDe(analyse, API, n)),
  ];
  return valeurs
    .filter((v) => v?.module === 'steami' && ['classe', 'objet'].includes(v.genre))
    .map((v) => v.classe);
}

// The last texts read: only the file being typed changes.
let lus = new Map();

// fichiers: those of a project, [{ nom, contenu }]. Gives the ids of capteurs.mjs, in
// its order.
export function capteursUtilises(fichiers) {
  const avant = lus;
  lus = new Map();
  for (const { nom, contenu } of fichiers) {
    if (estPython(nom)) lus.set(contenu, avant.get(contenu) ?? classesNommees(contenu));
  }
  const noms = new Set([...lus.values()].flat());
  return CAPTEURS.filter((c) => c.classes.some((n) => noms.has(n))).map((c) => c.id);
}
