// What to write instead of a name that Pyright does not know after a dot, led.onn, or in an
// import, from steami import Ledd. Over the analysis of portee.mjs. Pure.
//
// aideDuMembre(analyse, api, { nom, de }) -> { aide: 'membre', objet, proposition }, or null:
//   not sure, nothing is to be said. Pyright and the completion have to agree: a variable that
//   is given a number, then a text, has the names of both, and Pyright reports it.
//   objet: what is written before the dot, null when it is long; proposition: the only close
//   name, or null.
// aideDeLImport(analyse, api, { nom, de }) -> { aide: 'importe', objet, proposition }, or null;
//   objet: the module.
// sure: the program has just failed there, there is nothing to be careful of.
import { meresDe } from './classes.mjs';
import { membres } from './modele.mjs';
import { membresSiens, resultatDe } from './portee.mjs';
import { typePython } from './types.mjs';
import { aLesMemesLettres, aUneLettre, seul } from './voisins.mjs';

// top is one letter away from pop, and set from get: a short name with another letter is
// another name; not RDE, which has the letters of RED.
const LETTRES_MIN = 3;
const LETTRES_MIN_CHANGEE = 4;
const OBJET_COURT = /^[A-Za-z_\u00a1-\uffff][\w.\u00a1-\uffff]{0,19}$/;

const noeudA = ({ arbre }, position) => arbre.resolveInner(position, 1);

function nomProche(nom, noms) {
  const memes = noms.filter((n) => aLesMemesLettres(n, nom));
  if (memes.length > 0) return seul(memes);
  return seul(
    noms.filter((n) => {
      const changee = n.length === nom.length && [...n].sort().join() !== [...nom].sort().join();
      const min = changee ? LETTRES_MIN_CHANGEE : LETTRES_MIN;
      return nom.length >= min && aUneLettre(nom, n);
    }),
  );
}

const meres = (analyse, api) =>
  [...analyse.siennes.values()]
    .filter(({ valeur }) => valeur.estClasse)
    .flatMap(({ noeud }) => meresDe(noeud).map((mere) => resultatDe(analyse, api, mere)));
const sansMereDAilleurs = (analyse, api) =>
  meres(analyse, api).every((mere) => mere?.genre === 'sienne');

// The names after the dot, as the completion gives them; null when it does not know.
function nomsApres(analyse, api, avant, prive) {
  const valeur = resultatDe(analyse, api, avant);
  const { genre, module, classe = null } = valeur ?? {};
  if (!genre || genre === 'autre') return null;
  const siens = membresSiens(analyse, api, avant, valeur);
  // The private names are not described: only those of self, without a class of the library above.
  if (prive && !(siens && analyse.lire(avant) === 'self' && sansMereDAilleurs(analyse, api)))
    return null;
  if (siens) return siens.map(({ nom }) => nom);
  if (genre === 'donnee') {
    const type = typePython(api, valeur);
    return type ? membres(api, null, type).map(({ nom }) => nom) : null;
  }
  return module ? membres(api, module, classe).map(({ nom }) => nom) : null;
}

const classesQuiDonnent = (portee, nom) =>
  portee.dedans.reduce(
    (n, p) => n + classesQuiDonnent(p, nom),
    portee.genre === 'classe' && portee.liaisons.has(nom) ? 1 : 0,
  );

// Whether the program gives this name to some object, or asks which ones there are.
function estDonne({ texte, attributs, portees }, nom) {
  if (attributs.has(nom) || /\b(setattr|dir)\s*\(/.test(texte)) return true;
  if (new RegExp(`\\b(has|get|del)attr\\s*\\([^)]*['"]${nom}['"]`).test(texte)) return true;
  return classesQuiDonnent(portees, nom) > 0;
}

// What nobody knows of the classes of the program: a base from elsewhere changes what they
// hold, and a class below may give another object to self.ecran.
function estChangeant(analyse, api, avant) {
  const nom = avant.getChild('PropertyName');
  if (nom && classesQuiDonnent(analyse.portees, analyse.lire(nom)) > 1) return true;
  return meres(analyse, api).some((mere) => !mere);
}

export function aideDuMembre(analyse, api, { nom, de }, { sure = false } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'MemberExpression') return null;
  const avant = noeud.firstChild;
  const connus = nomsApres(analyse, api, avant, nom.startsWith('_'));
  if (!sure) {
    if (!connus || connus.includes(nom) || estDonne(analyse, nom)) return null;
    if (estChangeant(analyse, api, avant)) return null;
  }
  const ecrit = analyse.lire(avant);
  return {
    aide: 'membre',
    objet: OBJET_COURT.test(ecrit) ? ecrit : null,
    proposition: nomProche(nom, connus ?? []),
  };
}

export function aideDeLImport(analyse, api, { nom, de }) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  const [, module] = /^from\s+([\w.]+)\s+import\b/.exec(analyse.lire(noeud)) ?? [];
  if (noeud.name !== 'ImportStatement' || !module) return null;
  const connus = membres(api, module, null).map((m) => m.nom);
  if (connus.includes(nom) || nom.startsWith('_')) return null;
  return { aide: 'importe', objet: module, proposition: nomProche(nom, connus) };
}
