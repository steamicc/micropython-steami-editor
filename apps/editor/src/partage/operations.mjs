// The shared copies of the projects of this editor: the package, with their format.
import * as operations from '@steamicc/partage/operations';
import { compresserProjet, lireProjetCompresse } from '../projet/partage.mjs';

const FORMAT = { compresser: compresserProjet, lire: lireProjetCompresse };

export {
  envoyerCopie,
  supprimerCopie,
  supprimerCopiesDuProjet,
} from '@steamicc/partage/operations';
export const preparerCopie = (projet) => operations.preparerCopie(projet, FORMAT);
export const creerPartage = (options) => operations.creerPartage({ ...options, format: FORMAT });
