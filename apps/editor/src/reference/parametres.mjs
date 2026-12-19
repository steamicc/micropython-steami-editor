// The help on the parameters of the call that holds the cursor. Pure: a state of the
// editor and the API file, no DOM.
//
// aideParametres(etat, position, api) -> { membre, courant, debut, ouvrante } | null:
//   the function (Membre of modele.mjs); the one of its parametres being written, or
//   null; where the call and its parenthesis start. null when the call is unknown or
//   takes nothing.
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

// The arguments, cut at the commas: { nom: before =, or null, etoile: *list }.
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
    nom: suivant?.name === 'AssignOp' ? analyse.lire(premier) : null,
    etoile: /^\*/.test(premier?.name ?? ''),
  }));
  return { lus, courant };
}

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
