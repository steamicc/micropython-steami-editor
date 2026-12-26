// Déroulement du bouton « Vérifier la pile radio » (exemples BLE) : le
// parcours lui-même (lectures par l'operator d'EasyFlash, décisions, règles
// de sûreté, installation) vient du paquet @steamicc/board-connection
// (pile-radio, pile-radio-logique, pile-radio-operateur), testé là-bas. Ce
// module ne garde que ce qui est propre au wiki :
// - LIBELLES_WIKI, les mots du wiki insérés dans les textes du paquet
//   (deps.libelles de verifier, passé par pile-radio/index.jsx) : avec eux,
//   chaque texte est celui que le wiki affichait avant le paquet, octet pour
//   octet (deroulement.test.mjs) ;
// - TEXTES_WIKI, les textes construits avec ces libellés, pour affichage.mjs
//   et les tests ;
// - parcoursPile, la vérification unique de la page.
//
// L'interface lit aussi localStorage['steami-pile-radio-forcer'] === '1'
// (deps.forcer, indicateur de développement : l'installation est proposée
// même quand la pile est à jour, pour l'essai complet sur la carte).
import { creerParcoursPile, textesPile } from '@steamicc/board-connection/pile-radio';

// Renvoi vers la procédure EasyFlash du wiki. L'interface fait de
// LIBELLE_RENVOI un lien vers la page (affichage.mjs, morceauxTexte).
export const LIBELLE_RENVOI = 'la page « Avec DapLink-EasyFlash »';

export const LIBELLES_WIKI = Object.freeze({
  action: 'Vérifier la pile radio',
  renvoi: LIBELLE_RENVOI,
  site: 'le wiki',
  televerser: 'téléverser',
  programme: "l'exemple",
});

export const TEXTES_WIKI = textesPile(LIBELLES_WIKI);

// Une seule vérification par page, comme la carte : EssayerExemple lit son
// état (estOccupee, par relaisPile) pour griser Téléverser et Déconnecter
// partout.
export const parcoursPile = creerParcoursPile();
