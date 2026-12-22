// The sentence for a mistake of diagnostic.mjs. Apart from extension.mjs, which loads
// after the page: the console needs it too.
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.verification;

export function messageDe({ cause, detail, ligne }) {
  if (detail === 'tabulation') return T.tabulation();
  if (cause === 'tropDecale' && ligne === 1) return T.tropDecaleDebut();
  if (cause === 'blocVideFin' && detail === 'commentaire') return T.blocVideFinCommentaire();
  if (cause === 'horsFonction' && detail === 'await') return T.horsFonctionAsync(detail);
  return T[cause](detail);
}
