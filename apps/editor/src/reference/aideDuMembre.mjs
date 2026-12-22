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
// options: { sure, autres }. sure: the program has just failed there, there is nothing to be
//   careful of; autres: what autresFichiers(fichiers, ouvert) gives, the analyses of the other
//   files of the project: they may give names to the objects of this one.
import { meresDe } from './classes.mjs';
import { membres } from './modele.mjs';
import { analyserTexte, membresSiens, resultatDe } from './portee.mjs';
import { typePython } from './types.mjs';
import { aLesMemesLettres, aUneLettre, seul } from './voisins.mjs';

// top is one letter away from pop, and set from get: a short name with another letter is
// another name; not RDE, which has the letters of RED.
const LETTRES_MIN = 3;
const LETTRES_MIN_CHANGEE = 4;
// The module of our library that is described whole (scripts/pyright.mjs).
const COMPLET = 'steami';
const OBJET_COURT = /^[A-Za-z_\u00a1-\uffff][\w.\u00a1-\uffff]{0,19}$/;

const noeudA = ({ arbre }, position) => arbre.resolveInner(position, 1);

function nomProche(nom, noms) {
  const autres = noms.filter((n) => n !== nom);
  const memes = autres.filter((n) => aLesMemesLettres(n, nom));
  if (memes.length > 0) return seul(memes);
  return seul(
    autres.filter((n) => {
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

// The description of this module, and of its classes, has every name. In those of MicroPython,
// some are missing: time.strftime, asyncio.Loop.
const estComplet = (api, module) => module === COMPLET || api.modules[module]?.source === 'projet';

// { noms, complet }: the names after the dot, as the completion gives them; null when it does
// not know. complet: there is no other one.
function nomsApres(analyse, api, avant, prive) {
  const valeur = resultatDe(analyse, api, avant);
  const { genre, module, classe = null } = valeur ?? {};
  if (!genre || genre === 'autre') return null;
  const siens = membresSiens(analyse, api, avant, valeur);
  // The private names are not described: only those of self, without a class of the library above.
  if (prive && !(siens && analyse.lire(avant) === 'self' && sansMereDAilleurs(analyse, api)))
    return null;
  if (siens) return { noms: siens.map(({ nom }) => nom), complet: true };
  const type = genre === 'donnee' ? typePython(api, valeur) : null;
  if (genre === 'donnee' ? !type : !module) return null;
  const noms = membres(api, type ? null : module, type ?? classe).map(({ nom }) => nom);
  // A number, bytes: nobody has described them.
  return noms.length > 0 ? { noms, complet: type !== null || estComplet(api, module) } : null;
}

// ---- What the program does elsewhere, in this file and in the others of the project.

// They give names, or read those of an object, without writing them.
const CACHENT = /\b(exec|execfile|globals|locals|setattr|dir)\s*\(|\bimport\s*\*/;

function* classesDe(portee) {
  if (portee.genre === 'classe') yield portee;
  for (const p of portee.dedans) yield* classesDe(p);
}

// Whether one of these files gives this name to some object, or asks whether it is there.
function estDonne(analyses, nom) {
  const demande = new RegExp(`\\b(has|get|del)attr\\s*\\([^)]*['"]${nom}['"]`);
  return analyses.some(
    ({ texte, attributs, portees }) =>
      attributs.has(nom) ||
      demande.test(texte) ||
      [...classesDe(portees)].some((c) => c.liaisons.has(nom)),
  );
}

// The class around this place; where it starts, or null.
function classeAutour(noeud) {
  for (let n = noeud; n; n = n.parent) if (n.name === 'ClassDefinition') return n.from;
  return null;
}

// Whether x.nom may be something else than what this file says: two classes give it, one of
// them perhaps below the other, or another file does; or a base from elsewhere.
function estChangeant(analyse, api, avant, autres) {
  if (meres(analyse, api).some((mere) => !mere)) return true;
  const ecrit = avant.getChild('PropertyName');
  if (!ecrit) return false;
  const nom = analyse.lire(ecrit);
  if (autres.length > 0 && estDonne(autres, nom)) return true;
  const places = [
    ...(analyse.attributs.get(nom) ?? []).map(({ objet }) => objet),
    ...[...classesDe(analyse.portees)].flatMap((c) =>
      (c.liaisons.get(nom) ?? []).map((l) => noeudA(analyse, l.position)),
    ),
  ];
  return new Set(places.map(classeAutour).filter((c) => c !== null)).size > 1;
}

export function aideDuMembre(analyse, api, { nom, de }, { sure = false, autres = [] } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'MemberExpression') return null;
  const avant = noeud.firstChild;
  const connus = nomsApres(analyse, api, avant, nom.startsWith('_'));
  const proposition = nomProche(nom, connus?.noms ?? []);
  if (!sure) {
    if (!connus || connus.noms.includes(nom) || (!proposition && !connus.complet)) return null;
    if ([analyse, ...autres].some(({ texte }) => CACHENT.test(texte))) return null;
    if (estDonne([analyse, ...autres], nom)) return null;
    if (estChangeant(analyse, api, avant, autres)) return null;
  }
  const ecrit = analyse.lire(avant);
  return { aide: 'membre', objet: OBJET_COURT.test(ecrit) ? ecrit : null, proposition };
}

export function aideDeLImport(analyse, api, { nom, de }, { autres = [] } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'ImportStatement') return null;
  const [, module] = /^from\s+([\w.]+)\s+import\b/.exec(analyse.lire(noeud)) ?? [];
  if (!module || nom.startsWith('_')) return null;
  const connus = membres(api, module, null).map((m) => m.nom);
  const proposition = nomProche(nom, connus);
  if (connus.includes(nom) || (!proposition && !estComplet(api, module))) return null;
  if (autres.some(({ texte }) => CACHENT.test(texte))) return null;
  return { aide: 'importe', objet: module, proposition };
}

// The analyses of the other files of a project, once for each text.
const analyses = new Map(); // text -> Analyse
const ANALYSES_MAX = 50;
export function autresFichiers(fichiers, ouvert) {
  return fichiers
    .filter(({ nom }) => nom.endsWith('.py') && nom !== ouvert)
    .map(({ contenu }) => {
      if (analyses.size > ANALYSES_MAX) analyses.clear();
      if (!analyses.has(contenu)) analyses.set(contenu, analyserTexte(contenu));
      return analyses.get(contenu);
    });
}
