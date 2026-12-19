// Where « Insérer » puts a line in a program. Pure.
//
// Place: between two lines of text. { n: before the line n, or in its place (vide);
//   retrait; parents: the blocks that it is in, as in lignes.mjs;
//   deplacee?: why it is not at the cursor; mot?: see 'sortie' }
//   'instruction': the cursor is inside a statement,
//   'boucle': at the end of a loop, nothing runs below it,
//   'sortie': before return, break... (mot), nothing runs below them,
//   'affichage': before the last show(), to be seen,
//   'fin': at the end of the program.
//
// placeDuCurseur(programme, curseur, colonne, objet) -> Place | null: at the cursor, or
//   the closest place where the line runs; null when there is none. colonne: the one
//   wanted, or null. objet: the card of the screen when the line draws on it, or null.
// placeSansCurseur(programme, objet) -> the same when the cursor was never placed: at the
//   end of the main loop, or of the program.
// estPerdue(programme, ligne) -> boolean: this line of the program never runs.
import { finEnsemble, largeur } from './lignes.mjs';
import { valeurDe } from './portee.mjs';
import { API, noeuds } from './programme.mjs';

// The place at this line, at the allowed column that is the closest to the asked one.
function placeA(programme, n, vide, colonne) {
  const { lignes } = programme;
  const trouvee = lignes.findIndex((l) => l.de >= n);
  const iSuivante = trouvee < 0 ? lignes.length : trouvee;
  const suivante = lignes[iSuivante] ?? null;
  const precedente = lignes[iSuivante - 1] ?? null;
  if (!precedente) return { n, vide, retrait: suivante?.retrait ?? '', parents: [] };
  const apres = suivante ? largeur(suivante.retrait) : 0;

  if (precedente.ouvre) {
    const corps = apres > largeur(precedente.retrait);
    const retrait = corps ? suivante.retrait : precedente.retrait + programme.unite();
    return { n, vide, retrait, parents: [...precedente.parents, precedente] };
  }
  const fermee = suivante?.suite && colonne <= apres;
  if (fermee || precedente.decorateur) {
    // Between if and else, or under a decorator: after the whole statement.
    const fin = lignes[finEnsemble(lignes, fermee ? iSuivante : iSuivante - 1)];
    if (fin.decorateur) return null;
    const place = placeA(programme, fin.a + 1, false, fermee ? apres : colonne);
    return place && { ...place, deplacee: 'instruction' };
  }
  // The blocks that can go on here, from the inside.
  const niveaux = [precedente, ...precedente.parents.toReversed()].map((l) => l.retrait);
  const permis = niveaux.filter((r) =>
    suivante?.suite ? largeur(r) > apres : largeur(r) >= apres,
  );
  const retrait =
    permis.find((r) => largeur(r) <= colonne) ?? permis.at(-1) ?? suivante?.retrait ?? '';
  const parents = precedente.parents.filter((p) => largeur(p.retrait) < largeur(retrait));
  return { n, vide, retrait, parents };
}

// ---- What runs.

const estCorpsDuElse = (corps) => {
  let avant = corps.prevSibling;
  while (avant && avant.name !== 'Body' && avant.name !== 'else') avant = avant.prevSibling;
  return avant?.name === 'else';
};

// Whether this break ends this loop, and not another one inside it.
function termine(sortie, boucle) {
  for (let n = sortie; n.parent; n = n.parent) {
    const { parent } = n;
    // After its else, a loop is over: the break is the one of the loop around.
    if (/^(For|While)Statement$/.test(parent.name) && !estCorpsDuElse(n)) {
      return parent.from === boucle.from;
    }
  }
  return false;
}

// while True: without a way out.
function estSansFin({ analyse }, { mot, suite, noeud }) {
  if (mot !== 'while' || suite || noeud?.name !== 'WhileStatement') return false;
  const condition = noeud.firstChild.nextSibling;
  if (!['True', '1'].includes(analyse.lire(condition))) return false;
  const sorties = noeuds(noeud, (n) => n.name === 'BreakStatement');
  return !sorties.some((s) => termine(s, noeud));
}

const SORTIES = { Return: 'return', Break: 'break', Continue: 'continue', Raise: 'raise' };
// The word that leaves the block at this line, also after a ;.
function sortie({ noeud }) {
  let enonce = noeud?.name === 'StatementGroup' ? noeud.firstChild : noeud;
  const seul = enonce === noeud;
  for (; enonce; enonce = seul ? null : enonce.nextSibling) {
    const mot = SORTIES[enonce.name.replace('Statement', '')];
    if (mot) return mot;
  }
  return null;
}

// The lines of the same block above a line of text.
const audessus = (lignes, parents, n) =>
  lignes.filter((l) => l.a < n && l.parents.at(-1) === parents.at(-1));

export const estPerdue = (programme, ligne) =>
  audessus(programme.lignes, ligne.parents, ligne.de).some(
    (l) => estSansFin(programme, l) || sortie(l),
  );

// ---- At the end of a block, or before what it shows.

// The last <screen>.show() of a block.
function dernierAffichage({ analyse, lignes }, parent, objet) {
  return lignes.findLast(({ parents, noeud }) => {
    if (parents.at(-1) !== parent || noeud?.name !== 'ExpressionStatement') return false;
    const appele = noeud.firstChild.name === 'CallExpression' ? noeud.firstChild.firstChild : null;
    const nom = appele?.getChild('PropertyName');
    if (!nom || analyse.lire(nom) !== objet.affichage) return false;
    const valeur = valeurDe(analyse, API, appele.firstChild);
    return valeur?.module === objet.module && valeur.classe === objet.classe;
  });
}

function avantAffichage(programme, parent, objet) {
  const ligne = objet && dernierAffichage(programme, parent, objet);
  if (!ligne) return null;
  const { de: n, retrait, parents } = ligne;
  return { n, vide: false, retrait, parents, deplacee: 'affichage' };
}

// At the end of the body of this loop.
function finDeBoucle(programme, boucle, objet) {
  const { lignes, textes } = programme;
  // pass on the same line, or the block missing: nowhere to go.
  if (!boucle.ouvre) return null;
  const affichage = avantAffichage(programme, boucle, objet);
  if (affichage) return affichage;
  const parents = [...boucle.parents, boucle];
  const corps = lignes.filter((l) => l.parents.includes(boucle));
  if (corps.length === 0) {
    const n = boucle.a + 1;
    return { ...placeA(programme, n, programme.vide(n), 0), deplacee: 'boucle' };
  }
  const { retrait } = corps[0];
  let n = corps.at(-1).a + 1;
  // Under its last comments.
  const commente = (l) => /^\s*#/.test(l ?? '') && largeur(l.match(/^\s*/)[0]) >= largeur(retrait);
  while (commente(textes[n])) n += 1;
  return { n, vide: false, retrait, parents, deplacee: 'boucle' };
}

// Below a loop without end, or below return: where the line runs.
function quiTourne(programme, place, objet) {
  let vivante = place;
  while (vivante) {
    const avant = audessus(programme.lignes, vivante.parents, vivante.n);
    const arret = avant.find((l) => estSansFin(programme, l) || sortie(l));
    if (!arret) return vivante;
    const mot = sortie(arret);
    if (mot) {
      const { de: n, retrait, parents } = arret;
      return { n, vide: false, retrait, parents, deplacee: 'sortie', mot };
    }
    vivante = finDeBoucle(programme, arret, objet);
  }
  return null;
}

export function placeDuCurseur(programme, curseur, colonneVoulue, objet) {
  const { lignes, textes, debuts } = programme;
  const n = debuts.findLastIndex((d) => d <= curseur && d <= debuts.at(-2));
  const i = lignes.findIndex((l) => l.de <= n && n <= l.a);
  let place;
  if (i < 0) {
    const vide = programme.vide(n);
    const colonne = colonneVoulue ?? largeur(textes[n].match(/^\s*/)[0]);
    place = placeA(programme, vide ? n : n + 1, vide, colonne);
  } else {
    let ligne = lignes[i];
    // Not before the text that describes the function.
    if (/^(def|class|async)$/.test(ligne.mot) && ligne.ouvre && lignes[i + 1]?.description) {
      ligne = lignes[i + 1];
    }
    place = placeA(programme, ligne.a + 1, false, colonneVoulue ?? largeur(ligne.retrait));
    if (place && lignes[i].a > n) place = { deplacee: 'instruction', ...place };
  }
  return quiTourne(programme, place, objet);
}

export function placeSansCurseur(programme, objet) {
  const { lignes, textes } = programme;
  const boucle = lignes.find((l) => l.parents.length === 0 && estSansFin(programme, l));
  let place;
  if (boucle) place = finDeBoucle(programme, boucle, objet);
  else {
    place = avantAffichage(programme, undefined, objet);
    if (!place) {
      const n = textes.findLastIndex((t) => t.trim() !== '') + 1;
      const fin = placeA(programme, n, programme.vide(n), 0);
      place = fin && { deplacee: n > 0 ? 'fin' : null, ...fin };
    }
  }
  return quiTourne(programme, place, objet);
}
