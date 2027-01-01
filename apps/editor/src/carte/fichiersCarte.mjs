// The files of the board (/flash): list, open, download, delete.
import { ArretDemande } from '@steamicc/board-connection/repl';
import { avecMain, avecSuffixe, nomDeCarteValide } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import {
  lireFichiersCarte,
  listerFlash,
  reparer,
  restaurerFichiersCarte,
  visibles,
  zipFichiersCarte,
} from './sauvegarde.mjs';
import { lancerTache, relireListe, texteErreur } from './tache.mjs';

const EXTENSIONS_TEXTE = /\.(?:py|txt|json|csv)$/i;

export const extensionTexte = (nom) => EXTENSIONS_TEXTE.test(nom);

// Can the editor show this file? contenu: bytes, or text.
export function estTexte(nom, contenu) {
  if (!extensionTexte(nom)) return false;
  if (typeof contenu === 'string') return true;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(contenu);
    return true;
  } catch {
    return false;
  }
}

export function tailleLisible(octets) {
  if (octets < 1000) return `${octets} o`;
  const ko = octets / 1000;
  return `${ko < 9.95 ? ko.toFixed(1).replace('.', ',') : Math.round(ko)} ko`;
}

// The new project that opens a file of the board. Throws an Error with the
// message to show when it cannot hold it.
export function projetDepuisCarte(nom, octets) {
  if (!estTexte(nom, octets)) throw new Error(TEXTES.carteFichierBinaire(nom));
  if (!nomDeCarteValide(nom)) throw new Error(TEXTES.carteFichierNom(nom));
  const contenu = new TextDecoder('utf-8').decode(octets);
  return {
    nom: avecSuffixe(nom, TEXTES.suffixeCarte),
    fichiers: avecMain([{ nom, contenu }]),
  };
}

export function listerCarte(dependances) {
  return lancerTache(
    {
      type: 'liste',
      async travail({ repl, changer, dire }) {
        dire(TEXTES.carteLecture);
        const liste = await listerFlash(repl);
        changer({ flash: { liste: visibles(liste), aJour: true } });
        return {};
      },
    },
    dependances,
  );
}

// The bytes of a file, or null (the reason is shown).
export async function lireDeLaCarte(nom, dependances) {
  const { valeur } = await lancerTache(
    {
      type: 'lecture',
      async travail({ repl, dire }) {
        dire(TEXTES.copieEnCours(nom));
        return { valeur: await repl.lireFichier(`/flash/${nom}`) };
      },
    },
    dependances,
  );
  return valeur;
}

// { zip, ignores, horsLimites } (see lireFichiersCarte), or null. zip: null without a file.
export async function toutLire(dependances) {
  const { valeur } = await lancerTache(
    {
      type: 'lecture',
      async travail({ repl, dire, continuer }) {
        dire(TEXTES.copiePreparation);
        const { fichiers, ignores, horsLimites } = await lireFichiersCarte(repl, {
          surEtape(nom) {
            if (!continuer()) throw new ArretDemande();
            dire(TEXTES.copieEnCours(nom));
          },
        });
        if (!continuer()) throw new ArretDemande();
        return {
          valeur: {
            zip: fichiers.length ? zipFichiersCarte(fichiers) : null,
            ignores,
            horsLimites,
          },
        };
      },
    },
    dependances,
  );
  return valeur;
}

export function restaurerCarte(fichiers, dependances, { numeroSerie = null } = {}) {
  return lancerTache(
    {
      type: 'restauration',
      numeroSerie,
      async travail(outils) {
        const { repl, dire, continuer } = outils;
        if (numeroSerie !== null && dependances.carte.numeroSerie !== numeroSerie) {
          return { erreur: TEXTES.actionPerdue };
        }
        let resultat = null;
        let erreur = null;
        try {
          resultat = await restaurerFichiersCarte(repl, fichiers, {
            continuer,
            surEtape({ phase, nom, rang, total }) {
              if (phase === 'verifier') dire(TEXTES.carteRestaurationVerification);
              else dire(TEXTES.carteRestaurationEnCours(nom, rang, total));
            },
          });
        } catch (err) {
          if (err instanceof ArretDemande) {
            await relireListe(outils);
            return { message: TEXTES.actionAnnulee };
          }
          erreur = err;
        }
        await relireListe(outils, erreur);
        if (erreur) return { erreur: texteErreur(erreur) };
        if (resultat.manquants.length > 0) {
          return { erreur: TEXTES.carteRestaurationIncomplete(resultat.manquants) };
        }
        return { message: TEXTES.carteRestauree(resultat.restaures.length) };
      },
    },
    dependances,
  );
}

export function supprimerDeLaCarte(nom, dependances) {
  return lancerTache(
    {
      type: 'suppression',
      async travail({ repl, changer, dire }) {
        dire(TEXTES.carteSuppression(nom));
        let erreur;
        try {
          // Its old copy, if any, must not come back in its place.
          await reparer(repl);
          await repl.supprimerFichier(`/flash/${nom}`);
        } catch (err) {
          erreur = err;
        }
        await relireListe({ repl, changer }, erreur);
        return erreur ? { erreur: texteErreur(erreur) } : { message: TEXTES.carteSupprime(nom) };
      },
    },
    dependances,
  );
}
