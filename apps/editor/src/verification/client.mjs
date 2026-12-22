// The check of the editor, whole: what Editeur.jsx loads once it is shown. The workers come
// later still, at the first .py file.
//
// creerVerification({ surFaute }) -> { pour, allerALaFaute, reprendre, reessayer };
//   pour(nom, fichiers): the extension of this file of a project that has these files;
//   surFaute, allerALaFaute, reprendre: see extension.mjs; reessayer: the page is online again.
import { projetOuvert } from '../code/noms.mjs';
import { allerALaFaute, reprendre, verification } from './extension.mjs';
import { leVerificateur } from './nouveauVerificateur.mjs';

export function creerVerification({ surFaute }) {
  const { verifier, ecouterPret, reessayer } = leVerificateur();
  const extension = verification({ verifier, ecouterPret, surFaute });
  return {
    pour: (nom, fichiers) => [projetOuvert.of({ nom, fichiers }), extension],
    allerALaFaute,
    reprendre,
    reessayer,
  };
}
