import { estDemarrage } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { DialogueConfirmation, DialogueNom } from './Dialogues.jsx';

// The dialogs of the Fichiers tab, for the files of the project and of the board.
// Above the layout: a window that becomes too narrow for the panel folds it, and the
// name being typed stays. dialogue: { type: 'ajout' } | { type: 'renommage', nom } |
// { type: 'suppression', nom } | { type: 'suppressionCarte', nom }, or null.
// onFermer(reussi): whether the action was done, not cancelled.
export function DialoguesFichiers({
  dialogue,
  onAjouter,
  onRenommer,
  onSupprimer,
  onSupprimerDeLaCarte,
  onRestaurerSurLaCarte,
  onFermer,
}) {
  switch (dialogue?.type) {
    case 'ajout':
      return (
        <DialogueNom titre={TEXTES.ajouterFichierTitre} valider={onAjouter} onFermer={onFermer} />
      );
    case 'renommage':
      return (
        <DialogueNom
          titre={TEXTES.renommerFichierTitre}
          initial={dialogue.nom}
          valider={(nouveau) => onRenommer(dialogue.nom, nouveau)}
          onFermer={onFermer}
        />
      );
    case 'suppression':
      return (
        <DialogueConfirmation
          titre={TEXTES.confirmerSuppressionTitre}
          message={TEXTES.confirmerSuppression(dialogue.nom)}
          confirmer={TEXTES.supprimer}
          onConfirmer={() => onSupprimer(dialogue.nom)}
          onFermer={onFermer}
        />
      );
    case 'suppressionCarte':
      return (
        <DialogueConfirmation
          titre={TEXTES.carteConfirmerTitre}
          message={[
            TEXTES.carteConfirmer(dialogue.nom),
            estDemarrage(dialogue.nom) && TEXTES.carteConfirmerDemarrage,
          ]
            .filter(Boolean)
            .join(' ')}
          confirmer={TEXTES.supprimer}
          onConfirmer={() => {
            onSupprimerDeLaCarte(dialogue.nom);
          }}
          onFermer={onFermer}
        />
      );
    case 'restaurationCarte':
      return (
        <DialogueConfirmation
          titre={TEXTES.carteRestaurationTitre}
          message={TEXTES.carteRestaurationConfirmer(
            dialogue.fichiers.map((f) => f.nom),
            dialogue.ignores,
          )}
          confirmer={TEXTES.carteRestaurationBouton}
          onConfirmer={() => {
            onRestaurerSurLaCarte(dialogue.fichiers, { numeroSerie: dialogue.numeroSerie });
          }}
          onFermer={onFermer}
        />
      );
    default:
      return null;
  }
}
