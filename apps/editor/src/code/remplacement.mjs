// A text that comes from outside (the other tab of the project), put in the editor as a change:
// what follows the text (the mistake shown, the cursor, the scrolling) stays in place.
import { Annotation, Transaction } from '@codemirror/state';

export const exterieur = Annotation.define();

// The transaction from the text of this state to nouveau: only what differs is replaced.
export function remplacement(etat, nouveau) {
  const ancien = etat.doc.toString();
  const court = Math.min(ancien.length, nouveau.length);
  let debut = 0;
  while (debut < court && ancien[debut] === nouveau[debut]) debut += 1;
  let fin = 0;
  while (fin < court - debut && ancien.at(-1 - fin) === nouveau.at(-1 - fin)) fin += 1;
  return {
    changes: {
      from: debut,
      to: ancien.length - fin,
      insert: nouveau.slice(debut, nouveau.length - fin),
    },
    annotations: [exterieur.of(true), Transaction.addToHistory.of(false)],
  };
}
