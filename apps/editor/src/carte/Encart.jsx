import { useState } from 'react';
import {
  TEXTE_DUREE_INSTALLATION,
  TEXTE_EFFACEMENT,
  texteInstallation,
} from '@steamicc/board-connection/micropython-logique';
import { TEXTE_AUTRE_CAUSE } from '@steamicc/board-connection/deroulement';
import { Modale } from '../code/Dialogues.jsx';
import { telechargerOctets } from '../telechargement.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { adapterTexte } from './essai.mjs';
import { lireFichiersCarte, zipFichiersCarte } from './sauvegarde.mjs';

// The install erases the board: its files can be downloaded first, when
// MicroPython answers (an older version); a silent board cannot give them.
function Installation({ donnees, repl, onRepondre }) {
  const [copie, setCopie] = useState(null); // { texte, enCours, erreur }
  const lisible = donnees.raison === 'ancien';

  async function copier() {
    if (copie?.enCours) return;
    setCopie({ enCours: true, texte: TEXTES.copiePreparation });
    try {
      const { fichiers, ignores } = await lireFichiersCarte(repl, (nom) =>
        setCopie({ enCours: true, texte: TEXTES.copieEnCours(nom) }),
      );
      const phrases = [];
      if (fichiers.length) {
        telechargerOctets({
          nom: TEXTES.nomCopieCarte,
          octets: zipFichiersCarte(fichiers),
          type: 'application/zip',
        });
        phrases.push(TEXTES.copieLancee(TEXTES.nomCopieCarte));
      } else if (!ignores.length) phrases.push(TEXTES.copieVide);
      if (ignores.length) phrases.push(TEXTES.copieIgnores(ignores));
      setCopie({ texte: phrases.join(' ') });
    } catch (err) {
      setCopie({ texte: err.message, erreur: true });
    }
  }

  return (
    <Modale
      titre={TEXTES.installationTitre}
      onFermer={() => onRepondre('non')}
      enfants={
        <>
          <p className="dialogue-message">
            {adapterTexte(texteInstallation(donnees.version, donnees.raison))}
          </p>
          <p className="dialogue-message">{TEXTE_DUREE_INSTALLATION}</p>
          <p className="dialogue-message">
            <strong>{TEXTE_EFFACEMENT}</strong>
          </p>
          {donnees.autreCause && <p className="dialogue-message">{TEXTE_AUTRE_CAUSE}</p>}
          {lisible ? (
            <button
              type="button"
              className="bouton bouton-bordure"
              aria-disabled={copie?.enCours ? 'true' : undefined}
              onClick={copier}
            >
              {TEXTES.copierFichiersCarte}
            </button>
          ) : (
            <p className="dialogue-message">{TEXTES.copieImpossible}</p>
          )}
          <p className={copie?.erreur ? 'dialogue-erreur' : 'dialogue-copie'} role="status">
            {copie?.texte}
          </p>
          <div className="dialogue-actions">
            <button
              type="button"
              className="bouton bouton-bordure"
              autoFocus
              onClick={() => onRepondre('non')}
            >
              {TEXTES.annuler}
            </button>
            <button
              type="button"
              className="bouton bouton-principal"
              disabled={Boolean(copie?.enCours)}
              onClick={() => onRepondre('oui')}
            >
              {TEXTES.installer(donnees.version)}
            </button>
          </div>
        </>
      }
    />
  );
}

// The question the run waits for (session.demander). The editor pins no
// DAPLink and runs nothing that needs a confirmation: only the install comes.
export function Encart({ encart, repl, onRepondre }) {
  if (encart?.type !== 'installation') return null;
  return <Installation donnees={encart.donnees} repl={repl} onRepondre={onRepondre} />;
}
