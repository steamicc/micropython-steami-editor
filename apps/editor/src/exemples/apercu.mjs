// What the preview of an example makes of its entry in the index, without React.
import { TEXTES } from '../textes/fr.mjs';

// What Essayer runs from the preview. Its id is the one of no project: an error
// has no line to show in the project on screen.
export const idApercu = ({ id }) => `exemple:${id}`;

export function projetApercu(exemple, fichiers) {
  const { titre, confirmation } = exemple;
  return { id: idApercu(exemple), nom: titre, fichiers, ...(confirmation && { confirmation }) };
}

// A reason added by a later deployment is refused too, in general terms.
const raison = (phrases, essai, autre) => (Object.hasOwn(phrases, essai) ? phrases[essai] : autre);

// The simulator has room for the files that the RAM disk of the board cannot hold.
const essaiRefuse = ({ essai }, cible) =>
  essai !== undefined && !(cible === 'simulateur' && essai === 'taille');

// Why the example cannot be tried there ('simulateur' or 'carte'), or null: the only rule
// on `essai` (scripts/pages-exemples.mjs).
export const refusEssai = (exemple, cible) =>
  essaiRefuse(exemple, cible)
    ? raison(TEXTES.exempleSansEssai, exemple.essai, TEXTES.exempleSansEssaiAutre)
    : null;

// What must be known before a try, in a few words, or null.
export function avertissementBref(exemple, cible) {
  const { essai, revisions } = exemple;
  if (essaiRefuse(exemple, cible)) {
    return raison(TEXTES.exempleSansEssaiBref, essai, TEXTES.exempleSansEssaiAutreBref);
  }
  return revisions ? TEXTES.exempleAvertissementBref(revisions) : null;
}

// The message after a copy. quitte: the id of the project left; projets: those of
// the browser. Left without being saved, it may not be one of them.
export function avisCopie({ nom, quitte, projets, revenir }) {
  const precedent = projets.find((p) => p.id === quitte);
  if (!precedent) return { texte: TEXTES.exempleCopieSeule(nom), persistant: true };
  return {
    texte: TEXTES.exempleCopie(nom, precedent.nom),
    action: {
      libelle: TEXTES.exempleRevenir(precedent.nom),
      executer: () => revenir(precedent.id),
    },
  };
}
