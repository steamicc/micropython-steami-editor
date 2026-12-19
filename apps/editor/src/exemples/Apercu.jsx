import { useEffect, useId, useRef, useState } from 'react';
import { BoutonArreter, BoutonEssayer } from '../carte/BoutonsCarte.jsx';
import { Editeur } from '../code/Editeur.jsx';
import { Onglets } from '../code/Onglets.jsx';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { projetApercu, refusEssai } from './apercu.mjs';

// Not the ids of the code of the project, kept under the preview.
const idOnglet = (nom) => `onglet-apercu-${nom}`;
const ID_VOLET = 'volet-apercu';

// What the example does, what it needs, its files, its page. The long texts are cut
// after a few lines, and between wide side panels only the start shows (style.css),
// so that the code stays in view: a button gives the rest when there is some.
function Presentation({ exemple }) {
  const textes = useRef(null);
  const lien = useRef(null);
  const id = useId();
  const [ouvert, setOuvert] = useState(false);
  const [coupe, setCoupe] = useState(false);
  const { description, materiel, revisions } = exemple;
  const ajoutes = exemple.fichiers.filter((nom) => nom !== FICHIER_PRINCIPAL);

  useEffect(() => {
    if (ouvert) return undefined;
    let fini = false;
    const mesurer = () => {
      if (fini) return;
      const coupes = [...textes.current.children].some((p) => p.scrollHeight > p.clientHeight + 1);
      setCoupe(coupes || lien.current.getClientRects().length === 0);
    };
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(textes.current);
    // Another font may cut a text without changing the size observed.
    document.fonts?.ready.then(mesurer);
    return () => {
      fini = true;
      observateur.disconnect();
    };
  }, [ouvert]);

  return (
    <div className={ouvert ? 'apercu-texte' : 'apercu-texte apercu-texte-coupe'} id={id}>
      <div className="apercu-longs" ref={textes}>
        {description && <p className="apercu-description">{description}</p>}
        {materiel && (
          <p className="apercu-detail">
            <strong>{TEXTES.exempleMateriel}</strong> {materiel}
          </p>
        )}
      </div>
      {(ouvert || coupe) && (
        <button
          type="button"
          className="apercu-suite"
          aria-expanded={ouvert}
          aria-controls={id}
          onClick={() => setOuvert(!ouvert)}
        >
          {ouvert ? TEXTES.exempleReduire : TEXTES.exempleSuite}
        </button>
      )}
      {revisions && (
        <p className="apercu-avertissement">{TEXTES.exempleAvertissement(revisions)}</p>
      )}
      {ajoutes.length > 0 && (
        <p className="apercu-detail">
          <strong>{TEXTES.exempleFichiers}</strong> {ajoutes.join(', ')}
        </p>
      )}
      <p className="apercu-detail" ref={lien}>
        <strong>{TEXTES.exempleLien}</strong>{' '}
        <a href={exemple.lien.url} target="_blank" rel="noopener">
          {exemple.lien.page}
        </a>
        {TEXTES.exempleSite(exemple.lien.site)}
      </p>
    </div>
  );
}

// The example chosen, in place of the code of the project: what it does, its
// files in read-only, a try on the board, a copy in a new project. To mount with
// the id of the example as its key. fichiers: null while they load, or with
// erreur. ouvrable: a project can be left. enCours: this example runs on the
// board; nomProjet: the one that it leaves as it is.
export function Apercu({
  exemple,
  groupe,
  fichiers,
  erreur,
  onReessayer,
  onFermer,
  ouvrable,
  onOuvrir,
  absent,
  boutons,
  enCours,
  nomProjet,
  onEssayer,
  onArreter,
}) {
  const racine = useRef(null);
  const idTitre = useId();
  const [choisi, setChoisi] = useState(FICHIER_PRINCIPAL);
  const fichier = fichiers?.find((f) => f.nom === choisi) ?? fichiers?.[0];
  const refus = refusEssai(exemple);

  // The button goes with the message: the focus stays in the preview.
  function reessayer() {
    racine.current?.focus();
    onReessayer();
  }

  return (
    <section className="apercu" aria-labelledby={idTitre} ref={racine} tabIndex={-1}>
      <div className="apercu-tete">
        <div className="apercu-haut">
          <div>
            <p className="apercu-groupe">{TEXTES.exempleGroupe(groupe)}</p>
            <h2 id={idTitre}>{exemple.titre}</h2>
          </div>
          <button type="button" className="bouton bouton-bordure" onClick={onFermer}>
            {TEXTES.exempleFermer}
          </button>
        </div>
        <Presentation exemple={exemple} />
        <div>
          <div className="apercu-actions">
            <button
              type="button"
              className="bouton bouton-principal"
              disabled={!ouvrable || !fichiers}
              onClick={() => onOuvrir(projetApercu(exemple, fichiers))}
            >
              {TEXTES.exempleOuvrir}
            </button>
            {refus ? (
              <p className="apercu-refus">{refus}</p>
            ) : (
              <BoutonEssayer
                className="bouton-bordure"
                absent={absent}
                inactif={!boutons.essayer || !fichiers}
                onClick={() => onEssayer(projetApercu(exemple, fichiers))}
              >
                {TEXTES.exempleEssayer}
              </BoutonEssayer>
            )}
            {(!refus || boutons.arreter) && (
              <BoutonArreter absent={absent} inactif={!boutons.arreter} onClick={onArreter} />
            )}
          </div>
          {/* Always there: a live region added with its text is not announced. */}
          <p className="apercu-etat" role="status">
            {enCours && TEXTES.exempleEnCours(nomProjet)}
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
              noms={fichiers.map((f) => f.nom)}
              lectureSeule
              surModification={() => {}}
              idAide="apercu-aide"
            />
          </div>
        </>
      ) : (
        <div className="apercu-attente">
          {erreur ? (
            <>
              <p role="alert">{erreur.message}</p>
              <button type="button" className="bouton bouton-bordure" onClick={reessayer}>
                {TEXTES.reessayer}
              </button>
            </>
          ) : (
            <p role="status">{TEXTES.exempleChargement}</p>
          )}
        </div>
      )}
    </section>
  );
}
