// The check of the editor, whole: what Editeur.jsx loads once it is shown. The worker comes
// later still, at the first .py file.
//
// creerVerification({ surFaute }) -> { extension, allerALaFaute, reprendre, reessayer };
//   surFaute, allerALaFaute, reprendre: see extension.mjs; reessayer: see verificateur.mjs.
import { allerALaFaute, reprendre, verification } from './extension.mjs';
import { nouveauVerificateur } from './nouveauVerificateur.mjs';

// One for the page, never ended: another project makes another editor, which would load the
// engine again, and cut the load of the one before.
let verificateur = null;

export function creerVerification({ surFaute }) {
  verificateur ??= nouveauVerificateur();
  const { verifier, reessayer } = verificateur;
  return {
    extension: verification({ verifier, surFaute }),
    allerALaFaute,
    reprendre,
    reessayer,
  };
}
