// Opening a short link (`#p=`) in this editor: the package, with the format of the
// projects and the messages. No React here, useOuverture.js plugs it in.
import * as ouverture from '@steamicc/partage/ouverture';
import { lireProjetCompresse } from '../projet/partage.mjs';
import { avecSuffixe } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';

const T = TEXTES.partage.ouverture;

// { projet: { nom, fichiers }, ignores: [names left out] }.
async function lire(octets) {
  const { nom, fichiers, ignores } = await lireProjetCompresse(octets);
  return { projet: { nom: avecSuffixe(nom, TEXTES.suffixePartage), fichiers }, ignores };
}

export const lireCopie = (options) => ouverture.lireCopie({ ...options, lire });
export const creerOuverture = (options) => ouverture.creerOuverture({ ...options, lire });

// What to show for a state: { texte, erreur, reessayer, annulable }, or null.
export function avisOuverture(etat) {
  if (!etat) return null;
  if (etat.phase !== 'erreur') {
    return {
      texte: T.enCours,
      erreur: false,
      reessayer: false,
      annulable: etat.phase !== 'ouverture',
    };
  }
  return {
    texte: T.erreurs[etat.erreur] ?? T.erreurs.panne,
    erreur: etat.erreur !== 'annule',
    reessayer: !etat.definitive && etat.erreur !== 'desactive',
    annulable: false,
  };
}
