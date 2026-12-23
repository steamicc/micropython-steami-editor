// What to write instead of a name that the checker does not know after a dot, led.onn, or in an
// import, from steami import Ledd. Over the analysis of portee.mjs. Pure.
//
// conseilDuMembre(analyse, api, { nom, de }) -> { aide: 'membre', objet, proposition }, or null:
//   not sure, nothing is to be said. The checker and the completion have to agree, and the name must
//   exist nowhere: neither in Python, nor on the board, nor in the project.
//   objet: what is written before the dot, null when it is long; proposition: the only close
//   name, or null.
// conseilDeLImport(analyse, api, { nom, de }) -> { aide: 'importe', objet, proposition }, or null;
//   objet: the module.
// Both: { aide: 'ordinateur' | 'autreCarte', objet, avant, proposition } for a name that a module of
//   MicroPython only has elsewhere. objet: this module; avant: what the program writes before its
//   names, 'time.', 't.', or '' after from time import; proposition: a key of REMPLACEMENTS, or null.
// options: { sure, autres }. sure: the program has just failed there, there is nothing to be
//   careful of; autres: what autresFichiers(fichiers, ouvert) gives, the analyses of the other
//   files of the project: they may give names to the objects of this one.
import { cacheDesNoms } from '../reference/cacheDesNoms.mjs';
import { meresDe } from '../reference/classes.mjs';
import { membres, moduleDe } from '../reference/modele.mjs';
import {
  etatDe,
  existeSurLaCarte,
  nomsDuModule,
  venuDAilleurs,
} from '../reference/nomsDeLaCarte.mjs';
import { analyserTexte, membresSiens, resultatDe } from '../reference/portee.mjs';
import { typePython } from '../reference/types.mjs';
import { aLesMemesLettres, aUneLettre, seul } from '../reference/voisins.mjs';
import { tourneAussiAilleurs } from './ailleurs.mjs';

// top is one letter away from pop, and set from get: a short name with another letter is
// another name; not RDE, which has the letters of RED.
const LETTRES_MIN = 3;
const LETTRES_MIN_CHANGEE = 4;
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

// Whether a name that is not in this module, or in this class, exists nowhere. A program that also
// runs elsewhere may name what MicroPython, or Python, has there. analyses: those of the project.
function aTousSesNoms(api, module, classe, analyses) {
  if (etatDe(api, module, classe) !== 'complet') return false;
  const deMicroPython = api.modules[module].source === 'micropython';
  return !deMicroPython || !analyses.some(({ texte }) => tourneAussiAilleurs(texte));
}

// machine.DEEPSLEEP, of another board, is not machine.deepsleep misspelt.
const estUneAutreConstante = (nom, proposition) =>
  /^[A-Z][A-Z\d_]+$/.test(nom) && proposition?.toUpperCase() === nom && proposition !== nom;

// The advice for a name that this module only has elsewhere; undefined for any other name. null: the
// program may be right.
function conseilDAilleurs(api, module, nom, { sure, analyses, avant }) {
  const venu = api.modules[module]?.source === 'micropython' ? venuDAilleurs(module, nom) : null;
  if (!venu || nomsDuModule(api, module).includes(nom)) return undefined;
  if (!sure) {
    if (analyses.some(({ texte }) => tourneAussiAilleurs(texte))) return null;
    if (existeDansLeProjet(analyses, nom)) return null;
  }
  return { aide: venu.lieu, objet: module, avant, proposition: venu.remplacement };
}

// { noms, complet }: the names after the dot, as the completion gives them; null when it does
// not know. complet: there is no other one; duModule: their module, when
// they are not those of an object.
function nomsApres(analyse, api, avant, prive, autres) {
  const valeur = resultatDe(analyse, api, avant);
  const { genre, module, classe = null } = valeur ?? {};
  if (!genre || genre === 'autre') return null;
  const siens = membresSiens(analyse, api, avant, valeur);
  if (siens) {
    const meres = [...analyse.siennes.values()]
      .filter((s) => s.valeur.estClasse)
      .flatMap(({ noeud }) => meresDe(noeud).map((mere) => resultatDe(analyse, api, mere)));
    // Nobody knows what a class from elsewhere has, nor the private names of the library.
    if (meres.some((mere) => !mere)) return null;
    if (prive && !(analyse.lire(avant) === 'self' && meres.every((m) => m.genre === 'sienne')))
      return null;
    return { noms: siens.map(({ nom }) => nom), complet: true };
  }
  if (prive) return null;
  const type = genre === 'donnee' ? typePython(api, valeur) : null;
  if (genre === 'donnee' ? !type : !module) return null;
  const noms =
    type || classe
      ? membres(api, type ? null : module, type ?? classe).map(({ nom }) => nom)
      : nomsDuModule(api, module);
  // A number, bytes: nobody has described them.
  if (noms.length === 0) return null;
  const complet = !!type || aTousSesNoms(api, module, classe, [analyse, ...autres]);
  return { noms, complet, duModule: type || classe ? null : module };
}

// ---- A name that exists for something else is never reported: nobody can follow all that a
// variable holds, through the other classes and the other files.

const textes = new WeakMap(); // Analyse -> the texts of the program, with those of its f-strings
function textesDe(analyse) {
  if (!textes.has(analyse)) {
    const lus = [];
    analyse.arbre.iterate({
      enter({ name, node }) {
        if (/String$/.test(name)) lus.push(analyse.lire(node));
      },
    });
    textes.set(analyse, lus.join('\n'));
  }
  return textes.get(analyse);
}

// Whether a file of the project gives this name to some object or in some class, or has it in a
// text: hasattr(led, 'bleu'), namedtuple('P', 'largeur hauteur').
function existeDansLeProjet(analyses, nom) {
  const mot = new RegExp(`\\b${nom}\\b`);
  const dansUneClasse = (p) =>
    (p.genre === 'classe' && p.liaisons.has(nom)) || p.dedans.some(dansUneClasse);
  return analyses.some(
    (analyse) =>
      analyse.attributs.has(nom) ||
      cacheDesNoms(analyse).membres ||
      mot.test(textesDe(analyse)) ||
      dansUneClasse(analyse.portees),
  );
}

export function conseilDuMembre(analyse, api, { nom, de }, { sure = false, autres = [] } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'MemberExpression') return null;
  const avant = noeud.firstChild;
  const connus = nomsApres(analyse, api, avant, nom.startsWith('_'), autres);
  const ecrit = analyse.lire(avant);
  const objet = OBJET_COURT.test(ecrit) ? ecrit : null;
  if (connus?.duModule) {
    const venu = conseilDAilleurs(api, connus.duModule, nom, {
      sure,
      analyses: [analyse, ...autres],
      avant: `${ecrit.replace(/^[(\s]+|[)\s]+$/g, '')}.`,
    });
    if (venu !== undefined) return venu;
  }
  const proposition = nomProche(nom, connus?.noms ?? []);
  if (!sure) {
    if (!connus || connus.noms.includes(nom) || (!proposition && !connus.complet)) return null;
    if (connus.duModule && !connus.complet && estUneAutreConstante(nom, proposition)) return null;
    if (existeSurLaCarte(api, nom) || existeDansLeProjet([analyse, ...autres], nom)) return null;
  }
  return { aide: 'membre', objet, proposition };
}

export function conseilDeLImport(analyse, api, { nom, de }, { sure = false, autres = [] } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'ImportStatement') return null;
  const [, module] = /^from\s+([\w.]+)\s+import\b/.exec(analyse.lire(noeud)) ?? [];
  if (!module || nom.startsWith('_')) return null;
  const analyses = [analyse, ...autres];
  const venu = conseilDAilleurs(api, moduleDe(api, module), nom, { sure, analyses, avant: '' });
  if (venu !== undefined) return venu;
  const connus = nomsDuModule(api, module);
  const proposition = nomProche(nom, connus);
  if (connus.includes(nom)) return null;
  const sur = proposition && !estUneAutreConstante(nom, proposition);
  if (!sur && !aTousSesNoms(api, module, null, analyses)) return null;
  if (existeDansLeProjet(analyses, nom)) return null;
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
