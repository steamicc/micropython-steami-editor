import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { MenuActions } from './MenuActions.jsx';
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
              {nom !== FICHIER_PRINCIPAL && (
                <MenuActions
                  nom={TEXTES.actionsFichier(nom)}
                  inactif={lectureSeule}
                  actions={[
                    ['renommer', 'renommage'],
                    ['supprimer', 'suppression'],
                  ].map(([cle, type]) => ({
                    cle,
                    libelle: TEXTES[cle],
                    nom: `${TEXTES[cle]} ${nom}`,
                    agir: () => onDialogue({ type, nom }),
                  }))}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
