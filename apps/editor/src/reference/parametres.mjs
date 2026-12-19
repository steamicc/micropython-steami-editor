// The help on the parameters of the call that holds the cursor. Pure: a state of the
// editor and the API file, no DOM.
//
// aideParametres(etat, position, api) -> { membre, courant, debut, ouvrante } | null:
//   the function (Membre of modele.mjs); the one of its parametres being written, or
//   null; where the call and its parenthesis start. null when the call is unknown or
//   takes nothing.
// parametresANommer(etat, position, api) -> [parametre]: those that can be written by
//   name here, as color=. Only once the required ones are given, and never again a
//   parameter that already is. When a = follows, the argument is being renamed.
// appelsAutour(etat, position) -> [{ noeud, debut, ouvrante }]: the calls that hold the
//   position, the closest first.
import { analyser, membreDecrit, valeurDe } from './portee.mjs';

function appels(analyse, place) {
  const trouves = [];
  let noeud = analyse.arbre.resolveInner(place, -1);
  if (noeud.name === 'Comment') return trouves;
  for (; noeud; noeud = noeud.parent) {
    if (noeud.name !== 'ArgList' || noeud.parent?.name !== 'CallExpression') continue;
    const ouvrante = noeud.getChild('(');
    const fermante = noeud.getChild(')');
    if (!ouvrante || place < ouvrante.to || (fermante && place > fermante.from)) continue;
    trouves.push({
      noeud,
      debut: analyse.depuis(noeud.parent.from),
      ouvrante: analyse.depuis(ouvrante.from),
    });
  }
  return trouves;
}

export function appelsAutour(etat, position) {
  const analyse = analyser(etat);
  return appels(analyse, analyse.vers(position));
}

// The arguments, cut at the commas: { premier, suivant: nodes, nom: before =, or null, etoile: *list }.
function lireArguments(analyse, liste, place) {
  const tous = [{ noeuds: [] }];
  let courant = 0;
  for (let n = liste.firstChild; n; n = n.nextSibling) {
    if (n.name === ',') {
      tous.push({ noeuds: [] });
      if (n.to <= place) courant = tous.length - 1;
    } else if (n.name !== '(' && n.name !== ')' && n.name !== 'Comment') {
      tous.at(-1).noeuds.push(n);
    }
  }
  const lus = tous.map(({ noeuds: [premier, suivant] }) => ({
    premier,
    suivant,
    nom: suivant?.name === 'AssignOp' ? analyse.lire(premier) : null,
    etoile: /^\*/.test(premier?.name ?? ''),
  }));
  return { lus, courant };
}

// Between two arguments, the node is the list itself or one of its signs.
const estDans = (noeud, liste) =>
  (noeud.from === liste.from && noeud.to === liste.to && noeud.name === liste.name) ||
  (noeud.parent?.from === liste.from && noeud.parent.name === liste.name);

function parametreCourant(parametres, { lus, courant }) {
  const { nom, etoile } = lus[courant];
  if (nom !== null) return parametres.find((p) => p.nom === nom) ?? null;
  const avant = lus.slice(0, courant);
  // Nobody knows how many values *list gives.
  if (etoile || avant.some((a) => a.etoile)) return null;
  const nommes = avant.filter((a) => a.nom !== null).map((a) => a.nom);
  // After a name, only names are right: the first one that is still to give.
  if (nommes.length > 0) {
    const donnes = new Set(parametres.slice(0, avant.length - nommes.length).map((p) => p.nom));
    return parametres.find((p) => !donnes.has(p.nom) && !nommes.includes(p.nom)) ?? null;
  }
  for (const [i, p] of parametres.entries()) {
    if (p.multiple) return p;
    if (i === courant) return p.nomme ? null : p;
  }
  return null;
}

export function aideParametres(etat, position, api) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  const [appel] = appels(analyse, place);
  if (!appel) return null;
  const valeur = valeurDe(analyse, api, appel.noeud.parent.firstChild);
  const membre = membreDecrit(api, valeur);
  if (!membre || membre.parametres.length === 0) return null;
  return {
    membre,
    courant: parametreCourant(membre.parametres, lireArguments(analyse, appel.noeud, place)),
    debut: appel.debut,
    ouvrante: appel.ouvrante,
  };
}

export function parametresANommer(etat, position, api) {
  const analyse = analyser(etat);
  const place = analyse.vers(position);
  const [appel] = appels(analyse, place);
  if (!appel) return [];
  const noeud = analyse.arbre.resolveInner(place, -1);
  const { lus, courant } = lireArguments(analyse, appel.noeud, place);
  const { premier, suivant, nom } = lus[courant];
  // The start of an argument: not in f(a + b|), f([b|]) nor f(b| for b in c). With no
  // letter yet, the parser may put an empty error there.
  const vide = !premier || (premier.type.isError && premier.from === premier.to);
  const seul = premier?.name === 'VariableName' && place > premier.from && place <= premier.to;
  if (vide ? !estDans(noeud, appel.noeud) : !seul || (suivant && nom === null)) return [];
  const fonction = appel.noeud.parent.firstChild;
  const valeur = valeurDe(analyse, api, fonction);
  // Led.off(...) is first given the object.
  if (
    fonction.name === 'MemberExpression' &&
    valeurDe(analyse, api, fonction.firstChild)?.genre === 'classe'
  ) {
    return [];
  }
  const membre = membreDecrit(api, valeur);
  if (!membre) return [];
  // The functions in C of MicroPython refuse the names that are not said to be needed.
  const natif = api.modules[valeur.module]?.source === 'micropython';
  const { parametres } = membre;
  const autres = lus.filter((_, i) => i !== courant);
  // f(color=1, 'a') is a mistake, and f(color=1, *list) another one.
  if (lus.slice(courant + 1).some((a) => a.premier && a.nom === null)) return [];
  const sansNom = lus.slice(0, courant).filter((a) => a.nom === null);
  const inconnu = sansNom.some((a) => a.etoile);
  const multiple = parametres.findIndex((p) => p.multiple);
  const places = multiple < 0 ? parametres : parametres.slice(0, multiple);
  const donnes = new Set([
    ...places
      .filter((p) => !p.nomme)
      .slice(0, sansNom.length)
      .map((p) => p.nom),
    ...autres.map((a) => a.nom),
  ]);
  const restent = parametres.filter((p) => !p.multiple && !donnes.has(p.nom));
  if (!inconnu && restent.some((p) => p.obligatoire)) return [];
  return restent.filter((p) => !p.obligatoire && (!natif || p.nomme));
}
