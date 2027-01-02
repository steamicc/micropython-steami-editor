import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';
import {
  depuisDonnees,
  depuisFichier,
  ErreurArchive,
  estDonnees,
  pourTelechargement,
  verifierTaille,
} from './archive.mjs';
import { dateRelative } from './dateRelative.mjs';
import { encoderPartage, ErreurPartage, LIMITE_LIEN } from './partage.mjs';
import { depassementProjet } from './projet.mjs';
import { Modale } from '../code/Dialogues.jsx';
import {
  CopiesRestantes,
  DialoguePartage,
  DialogueSuppression,
  partage,
  useCopiesSupprimees,
} from '../partage/DialoguePartage.jsx';
import { telechargerOctets } from '@steamicc/board-connection/telechargement';

// Downloads the project: main.py alone as a .py, otherwise a .zip.
const telecharger = (projet) => telechargerOctets(pourTelechargement(projet));

// What the list says when a deletion is refused.
const REFUS_SUPPRESSION = {
  verrouille: TEXTES.suppressionVerrouillee,
  occupe: TEXTES.operationEchouee,
};

const idSupprimer = (id) => `supprimer-projet-${id}`;

function LigneProjet({ p, affiche, confirmation, onOuvrir, onDemander, onAnnuler, onSupprimer }) {
  if (confirmation) {
    return (
      <li className="projet-ligne projet-ligne-confirmation">
        <p className="projet-ligne-message">
          {TEXTES.supprimerProjetConfirmer(p.nom)}
          {affiche && ` ${TEXTES.supprimerAfficheSuite}`}
        </p>
        <div className="dialogue-actions">
          <button type="button" className="bouton bouton-bordure" autoFocus onClick={onAnnuler}>
            {TEXTES.annuler}
          </button>
          <button type="button" className="bouton bouton-danger" onClick={() => onSupprimer(p.id)}>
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
        id={idSupprimer(p.id)}
        className="bouton bouton-bordure"
        aria-label={`${TEXTES.supprimer} ${p.nom}`}
        onClick={() => onDemander(p.id)}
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
  // One row at a time asks for a confirmation.
  const [confirmation, setConfirmation] = useState(null);
  // A project shared by short links asks in a dialog of its own: { id, nom, bilan }.
  const [partages, setPartages] = useState(null);
  const copies = useCopiesSupprimees();
  const champ = useRef(null);
  const titre = useRef(null);

  useEffect(() => {
    let actif = true;
    listerProjets().then((l) => actif && setProjets(l));
    return () => {
      actif = false;
    };
  }, [listerProjets]);

  function annuler(id) {
    setConfirmation(null);
    // The button that had the focus is gone: give it back to the row.
    requestAnimationFrame(() => document.getElementById(idSupprimer(id))?.focus());
  }

  async function demander(id) {
    const bilan = partage && (await copies.bilan(id));
    if (bilan) setPartages({ id, nom: projets.find((p) => p.id === id).nom, bilan });
    else setConfirmation(id);
  }

  async function supprimer(id, avecCopies = false) {
    setRefus(null);
    setConfirmation(null);
    setPartages(null);
    let resultat;
    try {
      resultat = await supprimerProjet(id);
    } catch {
      resultat = 'occupe';
    }
    if (resultat !== 'ok') setRefus(REFUS_SUPPRESSION[resultat] ?? TEXTES.operationEchouee);
    else copies.apres(id, avecCopies);
    setProjets(await listerProjets());
    // The row is gone: the focus goes to the heading of the list.
    titre.current?.focus();
  }

  return (
    <Modale
      titre={TEXTES.ouvrirTitre}
      onFermer={onFermer}
      enfants={
        <>
          <h3 className="dialogue-sous-titre" tabIndex={-1} ref={titre}>
            {TEXTES.projetsNavigateur}
          </h3>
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
                  confirmation={confirmation === p.id}
                  onOuvrir={onChoisir}
                  onDemander={demander}
                  onAnnuler={() => annuler(p.id)}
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
          <CopiesRestantes restes={copies.restes} onReessayer={copies.reessayer} />
          {partages && (
            <DialogueSuppression
              nom={partages.nom}
              bilan={partages.bilan}
              onSupprimer={(avecCopies) => supprimer(partages.id, avecCopies)}
              onFermer={() => setPartages(null)}
            />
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
              accept=".py,.zip,.txt,.json,.csv"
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

// Asks what to do with work that could not be saved in the browser. A browser
// does not say whether a download went through: after it, the student confirms
// that the file is saved before the project is left.
function DialogueQuitter({ onTelecharger, onQuitter, onContinuer, onAnnuler }) {
  const [telecharge, setTelecharge] = useState(false);
  return (
    <Modale
      titre={TEXTES.quitterTitre}
      onFermer={onAnnuler}
      enfants={
        <>
          <p className="dialogue-message">
            {telecharge ? TEXTES.quitterApresTelechargement : TEXTES.quitterMessage}
          </p>
          <div className="dialogue-actions">
            {telecharge && (
              <button type="button" className="bouton bouton-principal" onClick={onContinuer}>
                {TEXTES.quitterContinuer}
              </button>
            )}
            <button
              type="button"
              className={telecharge ? 'bouton bouton-bordure' : 'bouton bouton-principal'}
              onClick={() => {
                onTelecharger();
                setTelecharge(true);
              }}
            >
              {telecharge ? TEXTES.quitterEnregistrerEncore : TEXTES.quitterEnregistrer}
            </button>
            {!telecharge && (
              <button type="button" className="bouton bouton-danger" onClick={onQuitter}>
                {TEXTES.quitterSans}
              </button>
            )}
            <button
              type="button"
              className="bouton bouton-bordure"
              data-focus-initial
              onClick={onAnnuler}
            >
              {TEXTES.annuler}
            </button>
          </div>
        </>
      }
    />
  );
}

// A click while another project opens does nothing: it lasts a moment.
const SANS_MESSAGE = { siOccupe() {} };

// New, Open, Save and Share, with the list of the projects of the browser and the
// question about work that is not saved. changement: the one of changement.mjs.
export function ActionsProjet({
  projet,
  changement,
  listerProjets,
  supprimerProjet,
  onAvis,
  onAjouterDonnees,
}) {
  const [liste, setListe] = useState(false);
  const [partageOuvert, setPartageOuvert] = useState(false);
  const question = useSyncExternalStore(changement.abonner, changement.getEtat);

  // A data file is added to the current project, like a file made with
  // « Ajouter un fichier »: the project checks the name, the duplicates and the count.
  async function ajouterDonnees(fichier) {
    try {
      verifierTaille(fichier.name, fichier.size);
      const { nom, contenu } = depuisDonnees(
        fichier.name,
        new Uint8Array(await fichier.arrayBuffer()),
      );
      onAjouterDonnees(nom, contenu);
    } catch (e) {
      // Every refusal names the file: it is still on the computer, to be fixed there.
      onAvis({
        texte: TEXTES.fichierRefuse(
          fichier.name,
          e instanceof Error ? e.message : TEXTES.fichierIllisible,
        ),
        erreur: true,
      });
      return;
    }
    setListe(false);
  }

  async function ouvrirDepuisFichier(fichier, { recuperer = false } = {}) {
    if (estDonnees(fichier.name)) return ajouterDonnees(fichier);
    let lu;
    try {
      verifierTaille(fichier.name, fichier.size, { recuperer });
      lu = depuisFichier(fichier.name, new Uint8Array(await fichier.arrayBuffer()), { recuperer });
    } catch (e) {
      const recuperable = e instanceof ErreurArchive && e.recuperable;
      // Close the file list dialog so the recovery action button in the alert is reachable.
      if (recuperable) setListe(false);
      onAvis({
        texte: e instanceof ErreurArchive ? e.message : TEXTES.fichierIllisible,
        erreur: true,
        ...(recuperable && {
          persistant: true,
          action: {
            libelle: TEXTES.ouvrirPourAlleger,
            executer: () => ouvrirDepuisFichier(fichier, { recuperer: true }),
          },
        }),
      });
      return;
    }
    setListe(false);
    changement.creer(
      { nom: lu.nom, fichiers: lu.fichiers },
      {
        ...SANS_MESSAGE,
        apres() {
          const depassement = recuperer ? depassementProjet(lu) : null;
          if (depassement) {
            onAvis({ texte: TEXTES.archiveOuvertePourAlleger(depassement), persistant: true });
          } else if (lu.ignores.length > 0) {
            // It says what was left out: it stays until it is closed.
            onAvis({ texte: TEXTES.entreesIgnorees(lu.ignores), persistant: true });
          }
        },
      },
    );
  }

  function enregistrerProjet(cible) {
    telecharger(cible);
    const depassement = depassementProjet(cible);
    if (depassement) {
      onAvis({
        texte: TEXTES.enregistrerHorsLimites(depassement),
        erreur: true,
        persistant: true,
      });
    }
  }

  async function partager() {
    let fragment;
    try {
      fragment = await encoderPartage(projet);
    } catch (e) {
      // Out of the bounds a link can carry: the same advice as for a long link.
      if (e instanceof ErreurPartage) fragment = '';
      else {
        onAvis({ texte: TEXTES.operationEchouee, erreur: true });
        return;
      }
    }
    if (fragment.length > LIMITE_LIEN || fragment === '') {
      onAvis({
        texte: TEXTES.lienTropLong,
        erreur: true,
        action: { libelle: TEXTES.enregistrer, executer: () => enregistrerProjet(projet) },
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
      <div className="projet-actions" role="group" aria-label={TEXTES.projetActions}>
        <BoutonIcone
          icone="nouveau"
          nom={TEXTES.nouveau}
          bulle={TEXTES.nouveauBulle}
          disabled={sansProjet}
          onClick={() => changement.creer(undefined, SANS_MESSAGE)}
        />
        <BoutonIcone
          icone="ouvrir"
          nom={TEXTES.ouvrir}
          bulle={TEXTES.ouvrirBulle}
          disabled={sansProjet}
          onClick={() => setListe(true)}
        />
        <BoutonIcone
          icone="enregistrer"
          nom={TEXTES.enregistrer}
          bulle={TEXTES.enregistrerBulle}
          disabled={sansProjet}
          onClick={() => enregistrerProjet(projet)}
        />
        <BoutonIcone
          icone="partager"
          nom={TEXTES.partagerLien}
          disabled={sansProjet}
          onClick={partage ? () => setPartageOuvert(true) : partager}
        />
      </div>
      {liste && (
        <ListeProjets
          idAffiche={projet?.id}
          listerProjets={listerProjets}
          supprimerProjet={supprimerProjet}
          onFichier={ouvrirDepuisFichier}
          onChoisir={(id) => {
            setListe(false);
            if (id !== projet?.id) changement.ouvrir(id, SANS_MESSAGE);
          }}
          onFermer={() => setListe(false)}
        />
      )}
      {partageOuvert && projet && (
        <DialoguePartage
          key={projet.id}
          projet={projet}
          onEnregistrer={() => enregistrerProjet(projet)}
          onFermer={() => setPartageOuvert(false)}
        />
      )}
      {question && (
        <DialogueQuitter
          onTelecharger={() => enregistrerProjet(projet)}
          onContinuer={changement.quitter}
          onQuitter={changement.quitter}
          onAnnuler={changement.rester}
        />
      )}
    </>
  );
}
