import { useState } from 'react';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { DialogueConfirmation, DialogueNom } from './Dialogues.jsx';
import { NomCourt } from './NomCourt.jsx';

// "Fichiers" tab of the left panel, "Projet" section: the files of the project.
export function PanneauFichiers({
  noms,
  actif,
  lectureSeule,
  onChoisir,
  onAjouter,
  onRenommer,
  onSupprimer,
  onRendreFocus,
}) {
  // { type: 'ajout' } | { type: 'renommage', nom } | { type: 'suppression', nom }
  const [dialogue, setDialogue] = useState(null);
  // `reussi`: the action was done (not cancelled); the focus then goes to the
  // editor (add, rename) or to the active tab (delete), as the button is gone.
  function fermer(reussi) {
    const type = dialogue?.type;
    setDialogue(null);
    if (reussi === true) onRendreFocus(type === 'suppression' ? 'onglet' : 'editeur');
  }

  return (
    <div className="fichiers">
      <div className="fichiers-entete">
        <span className="section-titre">{TEXTES.sectionProjet}</span>
        <button
          type="button"
          className="bouton bouton-bordure bouton-petit"
          disabled={lectureSeule}
          onClick={() => setDialogue({ type: 'ajout' })}
        >
          {TEXTES.ajouterFichier}
        </button>
      </div>
      <ul className="fichiers-liste" aria-label={TEXTES.sectionProjet}>
        {noms.map((nom) => {
          const protege = nom === FICHIER_PRINCIPAL;
          return (
            <li key={nom} className={nom === actif ? 'fichier fichier-actif' : 'fichier'}>
              <button
                type="button"
                className="fichier-nom"
                aria-current={nom === actif ? 'true' : undefined}
                onClick={() => onChoisir(nom)}
              >
                <NomCourt nom={nom} />
              </button>
              <button
                type="button"
                className="fichier-action"
                aria-label={`${TEXTES.renommer} ${nom}`}
                title={TEXTES.renommer}
                disabled={lectureSeule || protege}
                onClick={() => setDialogue({ type: 'renommage', nom })}
              >
                {TEXTES.renommer}
              </button>
              <button
                type="button"
                className="fichier-action"
                aria-label={`${TEXTES.supprimer} ${nom}`}
                title={TEXTES.supprimer}
                disabled={lectureSeule || protege}
                onClick={() => setDialogue({ type: 'suppression', nom })}
              >
                {TEXTES.supprimer}
              </button>
            </li>
          );
        })}
      </ul>
      {dialogue?.type === 'ajout' && (
        <DialogueNom titre={TEXTES.ajouterFichierTitre} valider={onAjouter} onFermer={fermer} />
      )}
      {dialogue?.type === 'renommage' && (
        <DialogueNom
          titre={TEXTES.renommerFichierTitre}
          initial={dialogue.nom}
          valider={(nouveau) => onRenommer(dialogue.nom, nouveau)}
          onFermer={fermer}
        />
      )}
      {dialogue?.type === 'suppression' && (
        <DialogueConfirmation
          titre={TEXTES.confirmerSuppressionTitre}
          message={TEXTES.confirmerSuppression(dialogue.nom)}
          confirmer={TEXTES.supprimer}
          onConfirmer={() => onSupprimer(dialogue.nom)}
          onFermer={fermer}
        />
      )}
    </div>
  );
}
