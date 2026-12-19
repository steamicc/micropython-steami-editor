import { useEffect, useImperativeHandle, useRef, useState } from 'react';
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
import { encoderPartage, ErreurPartage, LIMITE_LIEN, lireLienDeAdresse } from './partage.mjs';
import { Modale } from '../code/Dialogues.jsx';
import {
  CopiesRestantes,
  DialoguePartage,
  DialogueSuppression,
  partage,
  useCopiesSupprimees,
} from '../partage/DialoguePartage.jsx';
import { telechargerOctets } from '../telechargement.mjs';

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
          <div className="dialogue-actions dialogue-actions-colonne">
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

// New, Open, Save and Share, with the list of the projects of the browser.
// A change of project never overwrites the current one: the controller opens
// another project, and refuses ('bloque') to leave one whose work is not saved
// until the student has chosen. ref.ouvrir({ nom, fichiers }, apres) opens a
// new project made elsewhere (a file of the board, an example, a shared copy) by the
// same way: { siEchec, siAnnule } tell that it did not, an aborted `signal` gives it up.
// ref.rouvrir(id, apres) opens one of the browser.
export function ActionsProjet({
  projet,
  ouvrirProjet,
  creerEtOuvrir,
  listerProjets,
  supprimerProjet,
  onAvis,
  onAjouterDonnees,
  ref,
}) {
  const [liste, setListe] = useState(false);
  const [quitter, setQuitter] = useState(null); // { action, apres, suites }
  const [partageOuvert, setPartageOuvert] = useState(false);

  const echouer = () => onAvis({ texte: TEXTES.operationEchouee, erreur: true });

  // suites: { siOccupe, siAnnule, siEchec, signal }.
  async function changer(action, apres, suites = {}) {
    const { siOccupe, siEchec = echouer, signal } = suites;
    try {
      const resultat = await action({});
      if (resultat === 'bloque') {
        if (!signal?.aborted) setQuitter({ action, apres, suites });
        return;
      }
      if (resultat === 'absent') onAvis({ texte: TEXTES.projetIntrouvable, erreur: true });
      else if (resultat === 'occupe') siOccupe?.();
      else if (resultat === 'ok') apres?.();
    } catch {
      siEchec();
    }
  }

  // The question goes with what it was asked for (another link came meanwhile).
  const signalQuitter = quitter?.suites.signal;
  useEffect(() => {
    if (!signalQuitter) return undefined;
    const oublier = () => setQuitter(null);
    signalQuitter.addEventListener('abort', oublier);
    return () => signalQuitter.removeEventListener('abort', oublier);
  }, [signalQuitter]);

  // A link pasted in the address bar of an open tab only changes the fragment:
  // it goes the same way as at load, and opens a new project.
  const dernier = useRef(null);
  useEffect(() => {
    dernier.current = { changer, onAvis, creerEtOuvrir, ouvrirProjet };
  });
  useImperativeHandle(
    ref,
    () => ({
      ouvrir(nouveau, apres, { signal, siAnnule, siEchec } = {}) {
        const { changer: aller, onAvis: dire, creerEtOuvrir: creer } = dernier.current;
        const echec = siEchec ?? (() => dire({ texte: TEXTES.operationEchouee, erreur: true }));
        return aller((options) => (signal?.aborted ? 'perime' : creer(nouveau, options)), apres, {
          siOccupe: echec,
          siEchec: echec,
          siAnnule,
          signal,
        });
      },
      rouvrir(id, apres) {
        const { changer: aller, onAvis: dire, ouvrirProjet: ouvrir } = dernier.current;
        return aller((options) => ouvrir(id, options), apres, {
          siOccupe: () => dire({ texte: TEXTES.operationEchouee, erreur: true }),
        });
      },
    }),
    [],
  );
  useEffect(() => {
    async function surLien() {
      const lien = await lireLienDeAdresse();
      if (!lien) return;
      const { changer: aller, onAvis: dire, creerEtOuvrir: creer } = dernier.current;
      if (lien.erreur) dire({ texte: lien.erreur, erreur: true });
      else {
        const apres = lien.ignores?.length
          ? () => dire({ texte: TEXTES.lienIgnores(lien.ignores), persistant: true })
          : undefined;
        aller((options) => creer(lien.projet, options), apres, {
          // The fragment is already gone from the address: say so, do not lose the link silently.
          siOccupe: () => dire({ texte: TEXTES.lienNonOuvert, erreur: true }),
          siAnnule: () => dire({ texte: TEXTES.lienAnnule }),
        });
      }
    }
    window.addEventListener('hashchange', surLien);
    return () => window.removeEventListener('hashchange', surLien);
  }, []);

  async function quitterVraiment() {
    const { action, apres, suites } = quitter;
    const { siOccupe, siEchec = echouer } = suites;
    setQuitter(null);
    try {
      const resultat = await action({ quitterSansEnregistrer: true });
      if (resultat === 'ok') apres?.();
      else if (resultat === 'occupe') siOccupe?.();
    } catch {
      siEchec();
    }
  }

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

  async function ouvrirDepuisFichier(fichier) {
    if (estDonnees(fichier.name)) return ajouterDonnees(fichier);
    let lu;
    try {
      verifierTaille(fichier.name, fichier.size);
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
        if (lu.ignores.length > 0) {
          // It says what was left out: it stays until it is closed.
          onAvis({ texte: TEXTES.entreesIgnorees(lu.ignores), persistant: true });
        }
      },
    );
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
        <BoutonIcone
          icone="nouveau"
          nom={TEXTES.nouveau}
          bulle={TEXTES.nouveauBulle}
          disabled={sansProjet}
          onClick={() => changer((options) => creerEtOuvrir(undefined, options))}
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
          onClick={() => telecharger(projet)}
        />
        <BoutonIcone
          icone="partager"
          nom={TEXTES.partagerLien}
          disabled={sansProjet}
          onClick={partage ? () => setPartageOuvert(true) : partager}
        />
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
      {partageOuvert && projet && (
        <DialoguePartage
          key={projet.id}
          projet={projet}
          onEnregistrer={() => telecharger(projet)}
          onFermer={() => setPartageOuvert(false)}
        />
      )}
      {quitter && (
        <DialogueQuitter
          onTelecharger={() => telecharger(projet)}
          onContinuer={quitterVraiment}
          onQuitter={quitterVraiment}
          onAnnuler={() => {
            quitter.suites.siAnnule?.();
            setQuitter(null);
          }}
        />
      )}
    </>
  );
}
