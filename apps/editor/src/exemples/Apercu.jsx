import { useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { BoutonArreter, BoutonEssayer, IconeEssayer } from '../carte/BoutonsCarte.jsx';
import { Editeur } from '../code/Editeur.jsx';
import { Onglets } from '../code/Onglets.jsx';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { avertissementBref, projetApercu, refusEssai } from './apercu.mjs';
import { ErreurExemples } from './ErreurExemples.jsx';
import { ajusterHauteur } from './hauteur.mjs';

// Not the ids of the code of the project, kept under the preview.
const idOnglet = (nom) => `onglet-apercu-${nom}`;
const ID_VOLET = 'volet-apercu';

// The examples close to this one, each opening its own preview.
function Versions({ titre, exemples, onVersion }) {
  return (
    <p className="apercu-detail apercu-versions">
      <strong>{titre}</strong>
      {exemples.map(({ id, titre: nom }) => (
        <button key={id} type="button" className="apercu-version" onClick={() => onVersion(id)}>
          {nom}
        </button>
      ))}
    </p>
  );
}

// What the example does, what it needs, its files, its page. Where the panel is too
// low, only the start shows, with the warning in a few words: a button gives the rest
// (hauteur.mjs, style.css).
function Presentation({ exemple, principal, variantes, cible, onVersion }) {
  const id = useId();
  const texte = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const { description, materiel, revisions } = exemple;
  const ajoutes = exemple.fichiers.filter((nom) => nom !== FICHIER_PRINCIPAL);
  const refus = refusEssai(exemple, cible);
  const bref = avertissementBref(exemple, cible);

  // Opened again, it starts at its top: the browser keeps where it was.
  useLayoutEffect(() => {
    texte.current.scrollTop = 0;
  }, [ouvert]);

  return (
    <div
      className={ouvert ? 'apercu-texte' : 'apercu-texte apercu-texte-coupe'}
      id={id}
      ref={texte}
    >
      <div className="apercu-longs">
        {description && <p className="apercu-description">{description}</p>}
        {materiel && (
          <p className="apercu-detail">
            <strong>{TEXTES.exempleMateriel}</strong> {materiel}
          </p>
        )}
      </div>
      <button
        type="button"
        className="apercu-suite"
        aria-expanded={ouvert}
        aria-controls={id}
        onClick={() => setOuvert(!ouvert)}
      >
        {ouvert ? TEXTES.exempleReduire : TEXTES.exempleSuite}
      </button>
      {bref && <p className="apercu-bref">{bref}</p>}
      {revisions && (
        <p className="apercu-avertissement">{TEXTES.exempleAvertissement(revisions)}</p>
      )}
      {/* Next to the buttons when there is room. */}
      {refus && <p className="apercu-refus-deplace">{refus}</p>}
      {ajoutes.length > 0 && (
        <p className="apercu-detail">
          <strong>{TEXTES.exempleFichiers}</strong> {ajoutes.join(', ')}
        </p>
      )}
      {principal && (
        <Versions titre={TEXTES.exemplePrincipal} exemples={[principal]} onVersion={onVersion} />
      )}
      {variantes.length > 0 && (
        <Versions titre={TEXTES.exempleVersions} exemples={variantes} onVersion={onVersion} />
      )}
      <p className="apercu-detail">
        <strong>{TEXTES.exempleLien}</strong>{' '}
        <a href={exemple.lien.url} target="_blank" rel="noopener noreferrer">
          {exemple.lien.page}
          <span className="sr-seul"> {TEXTES.nouvelOnglet}</span>
        </a>
        {TEXTES.exempleSite(exemple.lien.site)}
      </p>
    </div>
  );
}

// The example chosen, in place of the code of the project: what it does, its
// files in read-only, a try, a copy in a new project. To mount with the id of the
// example as its key. principal, variantes: see versions(); onVersion(id) shows one of them.
// fichiers: null while they load, or with erreur. ouvrable: a
// project can be left. cible: where it is tried, 'simulateur' or 'carte'; choix: the
// choice between both; programme: its buttons (BoutonsCarte.jsx). enCours: where this
// example runs, or null; nomProjet: the project that it leaves as it is. ligne: the line
// of an error to show, { fichier, ligne, jeton }, or null.
export function Apercu({
  exemple,
  groupe,
  principal,
  variantes,
  onVersion,
  fichiers,
  erreur,
  onReessayer,
  onFermer,
  ouvrable,
  onOuvrir,
  cible,
  choix,
  programme,
  enCours,
  nomProjet,
  onEssayer,
  ligne,
  onVoirReference,
  ref,
}) {
  const racine = useRef(null);
  const tete = useRef(null);
  const idTitre = useId();
  const [choisi, setChoisi] = useState(FICHIER_PRINCIPAL);
  // The file of the line asked for, once: adjusted during the render that sees it come.
  const [ligneSuivie, setLigneSuivie] = useState(null);
  if (ligne && ligne.jeton !== ligneSuivie) {
    setLigneSuivie(ligne.jeton);
    setChoisi(ligne.fichier);
  }
  const fichier = fichiers?.find((f) => f.nom === choisi) ?? fichiers?.[0];
  const refus = refusEssai(exemple, cible);
  const pret = Boolean(fichier);

  useImperativeHandle(ref, () => ({ focus: () => racine.current?.focus() }), []);

  // Again when the panel or a text of the header changes its height (the window, the
  // font, « Lire la suite », a program that runs), and when the tabs come.
  useLayoutEffect(() => {
    const zone = racine.current;
    const ajuster = () => ajusterHauteur(zone);
    ajuster();
    const observateur = new ResizeObserver(ajuster);
    observateur.observe(zone);
    observateur.observe(tete.current);
    return () => observateur.disconnect();
  }, [pret]);

  // The button goes with the message: the focus stays in the preview.
  function reessayer() {
    racine.current?.focus();
    onReessayer();
  }

  return (
    <section className="apercu" aria-labelledby={idTitre} ref={racine} tabIndex={-1}>
      <div className="apercu-tete" ref={tete}>
        <div className="apercu-haut">
          <div>
            <p className="apercu-groupe">{TEXTES.exempleGroupe(groupe)}</p>
            <h2 id={idTitre} title={exemple.titre}>
              {exemple.titre}
            </h2>
          </div>
          <button type="button" className="bouton bouton-bordure" onClick={onFermer}>
            {TEXTES.exempleFermer}
          </button>
        </div>
        <Presentation
          exemple={exemple}
          principal={principal}
          variantes={variantes}
          cible={cible}
          onVersion={onVersion}
        />
        <div className="apercu-bas">
          <div className="apercu-actions">
            <button
              type="button"
              className="bouton bouton-principal"
              disabled={!ouvrable || !fichiers}
              onClick={() => onOuvrir(projetApercu(exemple, fichiers))}
            >
              {TEXTES.exempleOuvrir}
            </button>
            {choix}
            {refus ? (
              <p className="apercu-refus">{refus}</p>
            ) : (
              <BoutonEssayer
                className="bouton-bordure bouton-icone"
                absent={programme.absent}
                inactif={!programme.essayer || !fichiers}
                titre={programme.titre}
                onClick={() => onEssayer(projetApercu(exemple, fichiers))}
              >
                <IconeEssayer />
                {TEXTES.essayer}
              </BoutonEssayer>
            )}
            {(!refus || programme.arreter) && (
              <BoutonArreter
                absent={programme.absent}
                inactif={!programme.arreter}
                onClick={programme.onArreter}
              />
            )}
          </div>
          {/* Always there: a live region added with its text is not announced. */}
          <p className="apercu-etat" role="status">
            {enCours && (
              <span className="apercu-phrase">
                <span>{TEXTES.exempleEnCours.avant[enCours]}</span>
                <span className="apercu-phrase-nom">{nomProjet}</span>
                <span>{TEXTES.exempleEnCours.apres}</span>
              </span>
            )}
          </p>
        </div>
      </div>
      {fichier ? (
        <>
          <div className="barre-code">
            <Onglets
              noms={fichiers.map((f) => f.nom)}
              actif={fichier.nom}
              onChoisir={setChoisi}
              libelle={TEXTES.exempleOnglets}
              idOnglet={idOnglet}
              idVolet={ID_VOLET}
            />
            <span className="apercu-lecture">{TEXTES.exempleLectureSeule}</span>
          </div>
          <div
            role="tabpanel"
            id={ID_VOLET}
            aria-labelledby={idOnglet(fichier.nom)}
            className="volet-code"
          >
            <Editeur
              fichier={fichier}
              fichiers={fichiers}
              lectureSeule
              erreur={ligne}
              surModification={() => {}}
              idAide="apercu-aide"
              onVoirReference={onVoirReference}
              verifiee={false}
            />
          </div>
        </>
      ) : (
        <div className="apercu-attente">
          {erreur ? (
            <ErreurExemples erreur={erreur} onReessayer={reessayer} />
          ) : (
            <p role="status">{TEXTES.exempleChargement}</p>
          )}
        </div>
      )}
    </section>
  );
}
