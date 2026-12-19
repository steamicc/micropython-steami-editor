import { useEffect, useRef, useState } from 'react';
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
// MicroPython answers (an older version); a silent board cannot give them. An
// older version may also be kept, for Essayer as for Envoyer (« Continuer
// sans mettre à jour »): the package remembers it for the connection.
function Installation({ donnees, repl, onRepondre }) {
  const [copie, setCopie] = useState(null); // { texte, enCours, erreur }
  const lisible = donnees.raison === 'ancien';
  const boucle = donnees.raison === 'boucle';
  const effacement = boucle ? TEXTES.effacementBoucle : TEXTES.effacementSansCopie;

  // Annuler, Échap or a board that leaves: the dialog goes, the copy stops too.
  // Stopping the REPL ends the file being read; the files are only read.
  const abandon = useRef(null);
  useEffect(() => () => abandon.current?.(), []);

  async function copier() {
    if (copie?.enCours) return;
    const controleur = new AbortController();
    abandon.current = () => {
      controleur.abort();
      repl.arreter().catch(() => {});
    };
    setCopie({ enCours: true, texte: TEXTES.copiePreparation });
    try {
      const { fichiers, ignores } = await lireFichiersCarte(repl, {
        surEtape: (nom) => setCopie({ enCours: true, texte: TEXTES.copieEnCours(nom) }),
        signal: controleur.signal,
      });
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
      if (!controleur.signal.aborted) setCopie({ texte: adapterTexte(err.message), erreur: true });
    } finally {
      abandon.current = null;
    }
  }

  return (
    <Modale
      titre={TEXTES.installationTitre}
      onFermer={() => onRepondre('non')}
      enfants={
        <>
          <p className="dialogue-message">
            {boucle
              ? TEXTES.installationBoucle(donnees.version)
              : adapterTexte(texteInstallation(donnees.version, donnees.raison))}
          </p>
          <p className="dialogue-message">{adapterTexte(TEXTE_DUREE_INSTALLATION)}</p>
          <p className="dialogue-message">
            <strong>{lisible ? adapterTexte(TEXTE_EFFACEMENT) : effacement}</strong>
          </p>
          {donnees.autreCause && (
            <p className="dialogue-message">{adapterTexte(TEXTE_AUTRE_CAUSE)}</p>
          )}
          {lisible && (
            <button
              type="button"
              className="bouton bouton-bordure"
              aria-disabled={copie?.enCours ? 'true' : undefined}
              onClick={copier}
            >
              {TEXTES.copierFichiersCarte}
            </button>
          )}
          <p className={copie?.erreur ? 'dialogue-erreur' : 'dialogue-copie'} role="status">
            {copie?.texte}
          </p>
          {lisible && (
            <p className="dialogue-message dialogue-sans-mise-a-jour">
              {TEXTES.sansMiseAJourExplication}
            </p>
          )}
          <div className="dialogue-actions">
            <button
              type="button"
              className="bouton bouton-bordure"
              data-focus-initial
              onClick={() => onRepondre('non')}
            >
              {TEXTES.annuler}
            </button>
            {lisible && (
              <button
                type="button"
                className="bouton bouton-bordure"
                disabled={Boolean(copie?.enCours)}
                onClick={() => onRepondre('sans-mise-a-jour')}
              >
                {TEXTES.continuerSansMiseAJour}
              </button>
            )}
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

// Sending the project would replace these files of the board by others. They
// were read already: downloading them needs no exchange with the board.
function Remplacement({ donnees: { fichiers }, onRepondre }) {
  const [lance, setLance] = useState(null); // name of the download

  function telecharger() {
    const seul = fichiers.length === 1;
    const nom = seul ? fichiers[0].nom : TEXTES.nomRemplaces;
    telechargerOctets({
      nom,
      octets: seul ? fichiers[0].octets : zipFichiersCarte(fichiers),
      type: seul ? 'application/octet-stream' : 'application/zip',
    });
    setLance(nom);
  }

  return (
    <Modale
      titre={TEXTES.confirmerEnvoiTitre}
      onFermer={() => onRepondre('non')}
      enfants={
        <>
          <p className="dialogue-message">{TEXTES.confirmerEnvoi(fichiers.map((f) => f.nom))}</p>
          <button type="button" className="bouton bouton-bordure" onClick={telecharger}>
            {TEXTES.confirmerEnvoiTelecharger}
          </button>
          <p className="dialogue-copie" role="status">
            {lance && TEXTES.confirmerEnvoiLance(lance)}
          </p>
          <div className="dialogue-actions">
            <button
              type="button"
              className="bouton bouton-bordure"
              data-focus-initial
              onClick={() => onRepondre('non')}
            >
              {TEXTES.annuler}
            </button>
            <button
              type="button"
              className="bouton bouton-danger"
              onClick={() => onRepondre('oui')}
            >
              {TEXTES.confirmerEnvoiRemplacer}
            </button>
          </div>
        </>
      }
    />
  );
}

// An example that changes the board for good (its file of the USB drive, its
// configuration): what it does, from the index, before anything is sent.
function Confirmation({ donnees: { texte }, onRepondre }) {
  return (
    <Modale
      titre={TEXTES.confirmerEssaiTitre}
      onFermer={() => onRepondre('non')}
      enfants={
        <>
          <p className="dialogue-message">{TEXTES.confirmerEssai(texte)}</p>
          <div className="dialogue-actions">
            <button
              type="button"
              className="bouton bouton-bordure"
              data-focus-initial
              onClick={() => onRepondre('non')}
            >
              {TEXTES.annuler}
            </button>
            <button
              type="button"
              className="bouton bouton-danger"
              onClick={() => onRepondre('oui')}
            >
              {TEXTES.confirmerEssaiLancer}
            </button>
          </div>
        </>
      }
    />
  );
}

// The question the action waits for (session.demander). The one about the DAPLink
// never comes: the editor pins none.
export function Encart({ encart, repl, onRepondre }) {
  if (encart?.type === 'confirmation') {
    return <Confirmation donnees={encart.donnees} onRepondre={onRepondre} />;
  }
  if (encart?.type === 'remplacement') {
    return <Remplacement donnees={encart.donnees} onRepondre={onRepondre} />;
  }
  if (encart?.type !== 'installation') return null;
  return <Installation donnees={encart.donnees} repl={repl} onRepondre={onRepondre} />;
}
