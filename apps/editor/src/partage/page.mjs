// The information page « Partage et données » of this editor: the common text, and what
// is its own.
import { pagePartage as pageCommune } from '@steamicc/partage/page';

export const NOM_PAGE_PARTAGE = 'partage-et-donnees.html';

export const pagePartage = (reglage) =>
  pageCommune(reglage, {
    titre: 'Éditeur MicroPython STeaMi',
    envoye: 'Le programme (le nom du projet et ses fichiers)',
    suppression:
      'Quand un projet est supprimé, une case, non cochée au départ, permet de supprimer aussi ses copies en ligne. Sans elle, les liens déjà donnés continuent de marcher.',
  });
