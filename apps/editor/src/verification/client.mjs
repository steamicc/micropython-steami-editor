// The check of the editor, whole: what Editeur.jsx loads once it is shown. The worker comes
// later still, at the first .py file.
//
// creerVerification({ surFaute }) -> { extension, allerALaFaute, reprendre, reessayer, arreter };
//   surFaute, allerALaFaute, reprendre: see extension.mjs; reessayer, arreter: see verificateur.mjs.
import { allerALaFaute, reprendre, verification } from './extension.mjs';
import { creerVerificateur } from './verificateur.mjs';

const creerWorker = () =>
  new Worker(new URL('./verification.worker.mjs', import.meta.url), { type: 'module' });

export function creerVerification({ surFaute }) {
  const { verifier, reessayer, arreter } = creerVerificateur({
    creerWorker,
    base: new URL(`${import.meta.env.BASE_URL}simulateur/`, window.location.href).href,
  });
  return {
    extension: verification({ verifier, surFaute }),
    allerALaFaute,
    reprendre,
    reessayer,
    arreter,
  };
}
