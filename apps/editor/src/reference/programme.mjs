// A program of the student, read for « Insérer ». Pure.
//
// API: what the cards name, in the format of the API file: enough to know what the
//   variables of the program are.
// lireProgramme(texte) -> Programme, see below.
// noeuds(noeud, garde) -> this node of the tree and those in it, the ones that garde keeps.
// estImport, estFonction, estDefinition, estBoucle(ligne): what a line of lignes.mjs is.
import { largeur, lireLignes } from './lignes.mjs';
import { FICHES } from './phrases.mjs';
import { analyserTexte } from './portee.mjs';

export const API = { modules: {} };
function moduleApi(nom) {
  API.modules[nom] ??= { classes: {}, instances: {}, fonctions: {}, constantes: [] };
  return API.modules[nom];
}
for (const { module, classe, fonctions } of FICHES) {
  if (classe) {
    moduleApi(module).classes[classe] = { init: [], methodes: {}, proprietes: [], constantes: [] };
  }
  for (const f of fonctions) {
    if (module && !classe) moduleApi(module).fonctions[f.nom] = [];
    for (const i of f.imports ?? []) moduleApi(i.module).fonctions[i.nom] = [];
  }
}

export const estImport = (ligne) => ligne.noeud?.name === 'ImportStatement';
export const estBoucle = ({ noeud }) => /^(For|While)Statement$/.test(noeud?.name);
export const estFonction = ({ noeud }) => noeud?.name === 'FunctionDefinition';
export const estDefinition = ({ noeud }) => /^(Function|Class)Definition$/.test(noeud?.name);

export function noeuds(noeud, garde) {
  const liste = [];
  noeud.cursor().iterate(({ node }) => {
    if (garde(node)) liste.push(node);
  });
  return liste;
}

// How many lines Python would refuse for their indentation: Lezer accepts them.
function retraitsFaux(lignes) {
  const pile = [0];
  let faux = 0;
  lignes.forEach(({ retrait }, i) => {
    const colonne = largeur(retrait);
    const entre = colonne > pile.at(-1);
    if (entre !== Boolean(lignes[i - 1]?.ouvre)) faux += 1;
    if (entre) pile.push(colonne);
    while (pile.at(-1) > colonne) pile.pop();
    if (pile.at(-1) !== colonne) {
      faux += 1;
      pile.push(colonne);
    }
  });
  return faux;
}

export function lireProgramme(texte) {
  const analyse = analyserTexte(texte);
  const lignes = lireLignes(analyse);
  const textes = texte.split('\n');
  const debuts = [0];
  for (const ligne of textes) debuts.push(debuts.at(-1) + ligne.length + 1);
  return {
    analyse,
    lignes, // of Python
    textes, // of the text
    debuts, // where each one starts, and a last one after the end
    erreurs: noeuds(analyse.arbre.topNode, (n) => n.type.isError).length,
    retraitsFaux: retraitsFaux(lignes),
    noms: new Set(
      noeuds(analyse.arbre.topNode, (n) => n.name === 'VariableName').map(analyse.lire),
    ),
    // The line of Python at a position of the tree.
    ligneA(position) {
      const n = analyse.texte.slice(0, position).split('\n').length - 1;
      return lignes.find((l) => l.de <= n && n <= l.a) ?? null;
    },
    vide: (n) => n < textes.length && textes[n].trim() === '',
    // One more level.
    unite() {
      for (const { retrait, parents } of lignes) {
        const dehors = parents.at(-1)?.retrait;
        if (dehors !== undefined && retrait.length > dehors.length) {
          return retrait.slice(dehors.length);
        }
      }
      return '    ';
    },
  };
}
