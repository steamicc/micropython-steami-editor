// The number that a program gives to a function, read in its files: the 4 of
// radio.set_group(4). It is all that an extension knows of the program (programme.suivreAppel()
// in harnais.js), never its text.
import { estPython } from '../../projet/projet.mjs';
import { analyserTexte } from '../../reference/portee.mjs';
import { noeuds } from '../../reference/programme.mjs';

const nombreDe = (texte) =>
  /^(\d[\d_]*|0x[\da-f_]+)$/i.test(texte) ? Number(texte.replaceAll('_', '')) : null;

// The integers given to a name of a file, null for anything else: GROUPE = 3.
function valeursDe({ arbre, lire }, nom) {
  return noeuds(arbre.topNode, (n) => n.name === 'AssignStatement')
    .filter((n) => n.firstChild.name === 'VariableName' && lire(n.firstChild) === nom)
    .map((n) => (n.lastChild.name === 'Number' ? nombreDe(lire(n.lastChild)) : null));
}

// fichiers: [{ nom, contenu }]; fonction: the name of a method ('set_group') or of a function.
// Gives the first argument of its first call, an integer written there or in a constant;
// undefined without a call; null when only the run can tell.
export function argumentDe(fichiers, fonction) {
  const pythons = fichiers.filter(({ nom }) => estPython(nom));
  if (!pythons.some(({ contenu }) => contenu.includes(fonction))) return undefined;
  const analyses = pythons.map(({ contenu }) => analyserTexte(contenu));
  for (const analyse of analyses) {
    const { arbre, lire } = analyse;
    const [appel] = noeuds(arbre.topNode, (n) => {
      if (n.name !== 'CallExpression') return false;
      const { firstChild: appelee } = n;
      return lire(appelee.name === 'MemberExpression' ? appelee.lastChild : appelee) === fonction;
    });
    if (!appel) continue;
    const argument = appel.getChild('ArgList')?.firstChild?.nextSibling;
    if (!argument) return null;
    if (argument.name === 'Number') return nombreDe(lire(argument));
    if (argument.name !== 'VariableName') return null;
    // The file itself first: a constant may come from another one.
    const nom = lire(argument);
    const valeurs = [analyse, ...analyses]
      .map((a) => valeursDe(a, nom))
      .find((liste) => liste.length > 0);
    const [n, ...autres] = new Set(valeurs ?? []);
    return n !== undefined && autres.length === 0 ? n : null;
  }
  return undefined;
}
