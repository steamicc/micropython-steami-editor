// The sentence for a mistake of diagnostic.mjs, or for an unknown name. Apart from
// extension.mjs, which loads after the page: the console needs it too.
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.verification;

// aide, proposition: see reference/nomsInconnus.mjs.
export const aideDe = ({ aide, proposition }) => T.nomAide[aide ?? 'seul'](proposition);

export function messageDe(faute) {
  const { cause, detail, ligne } = faute;
  if (cause === 'nomInconnu') return T.nomInconnu(detail, aideDe(faute));
  if (detail === 'tabulation') return T.tabulation();
  if (cause === 'tropDecale' && ligne === 1) return T.tropDecaleDebut();
  if (cause === 'blocVideFin' && detail === 'commentaire') return T.blocVideFinCommentaire();
  if (cause === 'horsFonction' && detail === 'await') return T.horsFonctionAsync(detail);
  return T[cause](detail);
}
