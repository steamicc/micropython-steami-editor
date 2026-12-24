// The sentence for a mistake of trancher.mjs, or for an unknown name. Apart from
// extension.mjs, which loads after the page: the console needs it too.
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.verification;

// The mistake is an unknown name (nomMontre.mjs), which has no line of MicroPython.
export const estNom = (faute) => faute?.cause === 'nomInconnu';

// The sentence for a name that a module only has elsewhere, or null. nom: null, not to say it again.
function venuDAilleurs(nom, { aide, objet, avant, proposition }) {
  if (aide === 'autreCarte') return T.nomDAutreCarte(nom, objet);
  if (aide !== 'ordinateur') return null;
  return T.nomDOrdinateur(nom, proposition && T.remplacements[proposition](avant));
}

// aide, proposition, objet, avant: see nomsInconnus/nomsInconnus.mjs.
export function aideDe(inconnu) {
  const { aide, proposition } = inconnu;
  const ailleurs = venuDAilleurs(null, inconnu);
  if (ailleurs) return ailleurs;
  if ((aide === 'membre' || aide === 'importe') && proposition)
    return T.nomAide.proche(proposition);
  return T.nomAide[aide ?? 'seul'](proposition);
}

export function messageDe(faute) {
  const { cause, detail, ligne, objet } = faute;
  if (estNom(faute)) {
    const ailleurs = venuDAilleurs(detail, faute);
    if (ailleurs) return ailleurs;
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
