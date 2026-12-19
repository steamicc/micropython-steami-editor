import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { NomCourt } from './NomCourt.jsx';

// "Fichiers" tab of the left panel, "Projet" section: the files of the project.
// onDialogue: opens a dialog (DialoguesFichiers.jsx).
export function PanneauFichiers({ noms, actif, lectureSeule, onChoisir, onDialogue }) {
  return (
    <div className="fichiers">
      <div className="fichiers-entete">
        <span className="section-titre">{TEXTES.sectionProjet}</span>
        <button
          type="button"
          className="bouton bouton-bordure bouton-petit"
          disabled={lectureSeule}
          onClick={() => onDialogue({ type: 'ajout' })}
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
                onClick={() => onDialogue({ type: 'renommage', nom })}
              >
                {TEXTES.renommer}
              </button>
              <button
                type="button"
                className="fichier-action"
                aria-label={`${TEXTES.supprimer} ${nom}`}
                title={TEXTES.supprimer}
                disabled={lectureSeule || protege}
                onClick={() => onDialogue({ type: 'suppression', nom })}
              >
                {TEXTES.supprimer}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
