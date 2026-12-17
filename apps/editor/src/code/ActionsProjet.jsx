import { useEffect, useRef, useState } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { depuisFichier, ErreurArchive, pourTelechargement } from '../projet/archive.mjs';
import { dateRelative } from '../projet/dateRelative.mjs';
import { encoderPartage, LIMITE_LIEN } from '../projet/partage.mjs';
import { Modale } from './Dialogues.jsx';

// Downloads the project: main.py alone as a .py, otherwise a .zip.
function telecharger(projet) {
  const { nom, octets, type } = pourTelechargement(projet);
  const url = URL.createObjectURL(new Blob([octets], { type }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// What the list says when a deletion is refused.
const REFUS_SUPPRESSION = {
  verrouille: TEXTES.suppressionVerrouillee,
  occupe: TEXTES.operationEchouee,
};

function LigneProjet({ p, affiche, onOuvrir, onSupprimer }) {
  const [confirmation, setConfirmation] = useState(false);
  if (confirmation) {
    return (
      <li className="projet-ligne projet-ligne-confirmation">
        <p className="projet-ligne-message">{TEXTES.supprimerProjetConfirmer(p.nom)}</p>
        <div className="dialogue-actions">
          <button
            type="button"
            className="bouton bouton-bordure"
            autoFocus
            onClick={() => setConfirmation(false)}
          >
            {TEXTES.annuler}
          </button>
          <button
            type="button"
            className="bouton bouton-danger"
            onClick={() => {
              setConfirmation(false);
              onSupprimer(p.id);
            }}
          >
            {TEXTES.supprimer}
          </button>
        </div>
      </li>
    );
  }
  return (
    <li className="projet-ligne">
      <button type="button" className="projet-ouvrir" onClick={() => onOuvrir(p.id)}>
        <span className="projet-ouvrir-nom">
          {p.nom}
          {affiche && <span className="projet-etiquette">{TEXTES.projetAffiche}</span>}
        </span>
        <span className="projet-ouvrir-date">{TEXTES.modifieIl(dateRelative(p.modifieLe))}</span>
      </button>
      <button
        type="button"
        className="bouton bouton-bordure"
        aria-label={`${TEXTES.supprimer} ${p.nom}`}
        onClick={() => setConfirmation(true)}
      >
        {TEXTES.supprimer}
      </button>
    </li>
  );
}

// The projects of the browser, and the way to open a file.
function ListeProjets({
  idAffiche,
  listerProjets,
  supprimerProjet,
  onChoisir,
  onFichier,
  onFermer,
}) {
  const [projets, setProjets] = useState(null);
  const [refus, setRefus] = useState(null);
  const champ = useRef(null);

  useEffect(() => {
    let actif = true;
    listerProjets().then((l) => actif && setProjets(l));
    return () => {
      actif = false;
    };
  }, [listerProjets]);

  async function supprimer(id) {
    setRefus(null);
    let resultat;
    try {
      resultat = await supprimerProjet(id);
    } catch {
      resultat = 'occupe';
    }
    if (resultat !== 'ok') setRefus(REFUS_SUPPRESSION[resultat] ?? TEXTES.operationEchouee);
    setProjets(await listerProjets());
  }

  return (
    <Modale
      titre={TEXTES.ouvrirTitre}
      onFermer={onFermer}
      enfants={
        <>
          <h3 className="dialogue-sous-titre">{TEXTES.projetsNavigateur}</h3>
          {projets && projets.length === 0 && (
            <p className="dialogue-message">{TEXTES.aucunProjet}</p>
          )}
          {projets && projets.length > 0 && (
            <ul className="projets-liste">
              {projets.map((p) => (
                <LigneProjet
                  key={p.id}
                  p={p}
                  affiche={p.id === idAffiche}
                  onOuvrir={onChoisir}
                  onSupprimer={supprimer}
                />
              ))}
            </ul>
          )}
          {refus && (
            <p className="dialogue-erreur" role="alert">
              {refus}
            </p>
          )}
          <div className="projets-fichier">
            <button
              type="button"
              className="bouton bouton-bordure"
              onClick={() => champ.current?.click()}
            >
              {TEXTES.ouvrirFichier}
            </button>
            <span className="projets-fichier-aide">{TEXTES.ouvrirFichierAide}</span>
            <input
              ref={champ}
              type="file"
              accept=".py,.zip"
              hidden
              aria-label={TEXTES.ouvrirFichier}
              onChange={(e) => {
                const fichier = e.target.files?.[0];
                e.target.value = '';
                if (fichier) onFichier(fichier);
              }}
            />
          </div>
          <div className="dialogue-actions">
            <button type="button" className="bouton bouton-bordure" onClick={() => onFermer(false)}>
              {TEXTES.fermer}
            </button>
          </div>
        </>
      }
    />
  );
}

// Asks what to do with work that could not be saved in the browser.
function DialogueQuitter({ onEnregistrer, onQuitter, onAnnuler }) {
  return (
    <Modale
      titre={TEXTES.quitterTitre}
      onFermer={onAnnuler}
      enfants={
        <>
          <p className="dialogue-message">{TEXTES.quitterMessage}</p>
          <div className="dialogue-actions dialogue-actions-colonne">
            <button type="button" className="bouton bouton-principal" onClick={onEnregistrer}>
              {TEXTES.quitterEnregistrer}
            </button>
            <button type="button" className="bouton bouton-danger" onClick={onQuitter}>
              {TEXTES.quitterSans}
            </button>
            <button type="button" className="bouton bouton-bordure" autoFocus onClick={onAnnuler}>
              {TEXTES.annuler}
            </button>
          </div>
        </>
      }
    />
  );
}

// New, Open, Save and Share, with the list of the projects of the browser.
// A change of project never overwrites the current one: the controller opens
// another project, and refuses ('bloque') to leave one whose work is not saved
// until the student has chosen.
export function ActionsProjet({
  projet,
  ouvrirProjet,
  creerEtOuvrir,
  listerProjets,
  supprimerProjet,
  onAvis,
}) {
  const [liste, setListe] = useState(false);
  const [quitter, setQuitter] = useState(null); // { action, apres }

  async function changer(action, apres) {
    try {
      const resultat = await action({});
      if (resultat === 'bloque') {
        setQuitter({ action, apres });
        return;
      }
      if (resultat === 'absent') onAvis({ texte: TEXTES.projetIntrouvable, erreur: true });
      else if (resultat === 'ok') apres?.();
    } catch {
      onAvis({ texte: TEXTES.operationEchouee, erreur: true });
    }
  }

  async function quitterVraiment(avecFichier) {
    const { action, apres } = quitter;
    if (avecFichier) telecharger(projet);
    setQuitter(null);
    try {
      const resultat = await action({ quitterSansEnregistrer: true });
      if (resultat === 'ok') apres?.();
    } catch {
      onAvis({ texte: TEXTES.operationEchouee, erreur: true });
    }
  }

  async function ouvrirDepuisFichier(fichier) {
    let lu;
    try {
      lu = depuisFichier(fichier.name, new Uint8Array(await fichier.arrayBuffer()));
    } catch (e) {
      onAvis({
        texte: e instanceof ErreurArchive ? e.message : TEXTES.fichierIllisible,
        erreur: true,
      });
      return;
    }
    setListe(false);
    changer(
      (options) => creerEtOuvrir({ nom: lu.nom, fichiers: lu.fichiers }, options),
      () => {
        if (lu.ignores.length > 0) onAvis({ texte: TEXTES.entreesIgnorees(lu.ignores) });
      },
    );
  }

  async function partager() {
    let fragment;
    try {
      fragment = await encoderPartage(projet);
    } catch {
      onAvis({ texte: TEXTES.operationEchouee, erreur: true });
      return;
    }
    if (fragment.length > LIMITE_LIEN) {
      onAvis({
        texte: TEXTES.lienTropLong,
        erreur: true,
        action: { libelle: TEXTES.enregistrer, executer: () => telecharger(projet) },
      });
      return;
    }
    const adresse = `${window.location.origin}${window.location.pathname}#${fragment}`;
    try {
      await navigator.clipboard.writeText(adresse);
      onAvis({ texte: TEXTES.lienCopie });
    } catch {
      // Refused or missing permission: the link is shown, ready to copy.
      onAvis({ texte: TEXTES.lienACopier, lien: adresse });
    }
  }

  const sansProjet = !projet;
  return (
    <>
      <nav className="projet-actions" aria-label={TEXTES.projetActions}>
        <button
          type="button"
          className="bouton bouton-discret"
          disabled={sansProjet}
          onClick={() => changer((options) => creerEtOuvrir(undefined, options))}
        >
          {TEXTES.nouveau}
        </button>
        <button
          type="button"
          className="bouton bouton-discret"
          disabled={sansProjet}
          onClick={() => setListe(true)}
        >
          {TEXTES.ouvrir}
        </button>
        <button
          type="button"
          className="bouton bouton-discret"
          disabled={sansProjet}
          onClick={() => telecharger(projet)}
        >
          {TEXTES.enregistrer}
        </button>
        <button
          type="button"
          className="bouton bouton-bordure"
          disabled={sansProjet}
          onClick={partager}
        >
          {TEXTES.partagerLien}
        </button>
      </nav>
      {liste && (
        <ListeProjets
          idAffiche={projet?.id}
          listerProjets={listerProjets}
          supprimerProjet={supprimerProjet}
          onFichier={ouvrirDepuisFichier}
          onChoisir={(id) => {
            setListe(false);
            if (id !== projet?.id) changer((options) => ouvrirProjet(id, options));
          }}
          onFermer={() => setListe(false)}
        />
      )}
      {quitter && (
        <DialogueQuitter
          onEnregistrer={() => quitterVraiment(true)}
          onQuitter={() => quitterVraiment(false)}
          onAnnuler={() => setQuitter(null)}
        />
      )}
    </>
  );
}
