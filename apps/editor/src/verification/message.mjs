// The sentence for a mistake of trancher.mjs, or for an unknown name. Apart from
// extension.mjs, which loads after the page: the console needs it too.
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.verification;

// aide, proposition, objet: see nomsInconnus/nomsInconnus.mjs.
export function aideDe({ aide, proposition }) {
  if ((aide === 'membre' || aide === 'importe') && proposition)
    return T.nomAide.proche(proposition);
  return T.nomAide[aide ?? 'seul'](proposition);
}

export function messageDe(faute) {
  const { cause, detail, ligne, objet } = faute;
  if (cause === 'nomInconnu') {
    const aide = aideDe(faute);
    if (faute.aide === 'membre') return T.membreInconnu(detail, objet, aide);
    if (faute.aide === 'importe') return T.importInconnu(detail, objet, aide);
    return faute.aide === 'absent'
      ? T.nomAbsent(detail, faute.proposition)
      : T.nomInconnu(detail, aide);
  }
  if (detail === 'tabulation') return T.tabulation();
  if (cause === 'tropDecale' && ligne === 1) return T.tropDecaleDebut();
  if (cause === 'blocVideFin' && detail === 'commentaire') return T.blocVideFinCommentaire();
  if (cause === 'horsFonction' && detail === 'await') return T.horsFonctionAsync(detail);
  return T[cause](detail);
}
