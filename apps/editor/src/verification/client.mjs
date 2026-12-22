// The check of the editor, whole: what Editeur.jsx loads once it is shown. The worker comes
// later still, at the first .py file.
//
// creerVerification({ surFaute }) -> { extension, allerALaFaute, reprendre, reessayer, arreter };
//   surFaute, allerALaFaute, reprendre: see extension.mjs; reessayer, arreter: see verificateur.mjs.
import { allerALaFaute, reprendre, verification } from './extension.mjs';
import { nouveauVerificateur } from './nouveauVerificateur.mjs';

export function creerVerification({ surFaute }) {
  const { verifier, reessayer, arreter } = nouveauVerificateur();
  return {
    extension: verification({ verifier, surFaute }),
    allerALaFaute,
    reprendre,
    reessayer,
    arreter,
  };
}
