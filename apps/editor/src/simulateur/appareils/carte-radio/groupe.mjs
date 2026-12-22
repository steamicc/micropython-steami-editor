// The group of the messages that a program gives to set_group() of steami.Radio, read in its
// files.
import { estPython } from '../../../projet/projet.mjs';
import { analyserTexte } from '../../../reference/portee.mjs';
import { noeuds } from '../../../reference/programme.mjs';

export const GROUPE_DEFAUT = 0; // that of the library
export const estGroupe = (n) => Number.isInteger(n) && n >= 0 && n <= 255;

const nombreDe = (texte) =>
  /^(\d[\d_]*|0x[\da-f_]+)$/i.test(texte) ? Number(texte.replaceAll('_', '')) : null;

// The integers given to a name of a file, null for anything else: GROUPE = 3.
function valeursDe({ arbre, lire }, nom) {
  return noeuds(arbre.topNode, (n) => n.name === 'AssignStatement')
    .filter((n) => n.firstChild.name === 'VariableName' && lire(n.firstChild) === nom)
    .map((n) => (n.lastChild.name === 'Number' ? nombreDe(lire(n.lastChild)) : null));
}

// fichiers: [{ nom, contenu }]. Gives the group of the first set_group(), written there or in
// a constant; GROUPE_DEFAUT without set_group(); null when only the run can tell.
export function groupeDuProgramme(fichiers) {
  const pythons = fichiers.filter(({ nom }) => estPython(nom));
  if (!pythons.some(({ contenu }) => contenu.includes('set_group'))) return GROUPE_DEFAUT;
  const analyses = pythons.map(({ contenu }) => analyserTexte(contenu));
  for (const analyse of analyses) {
    const { arbre, lire } = analyse;
    const [appel] = noeuds(
      arbre.topNode,
      (n) =>
        n.name === 'CallExpression' &&
        n.firstChild.name === 'MemberExpression' &&
        lire(n.firstChild.lastChild) === 'set_group',
    );
    if (!appel) continue;
    const argument = appel.getChild('ArgList')?.firstChild?.nextSibling;
    if (!argument) return null;
    if (argument.name === 'Number') {
      const n = nombreDe(lire(argument));
      return estGroupe(n) ? n : null;
    }
    if (argument.name !== 'VariableName') return null;
    // The file itself first: a constant may come from another one.
    const nom = lire(argument);
    const valeurs = [analyse, ...analyses]
      .map((a) => valeursDe(a, nom))
      .find((liste) => liste.length > 0);
    const [n, ...autres] = new Set(valeurs ?? []);
    return estGroupe(n) && autres.length === 0 ? n : null;
  }
  return GROUPE_DEFAUT;
}
