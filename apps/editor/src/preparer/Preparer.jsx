// « Préparer les cartes » (#preparer): a teacher prepares a series of boards,
// one after another. Its own view, without the panels of the editor; the
// project of the student is not touched. The link to the board is the editor's
// (useCarte): a board connected on arrival is the first of the series.
// The sequence of one board is preparation.mjs; the series, serie.mjs.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import './preparer.css';
import { carte } from '@steamicc/board-connection/carte';
import { estOccupee as pileOccupee } from '@steamicc/board-connection/pile-radio';
import { creerRepl } from '@steamicc/board-connection/repl';
import { sessionOccupee, statutBandeau } from '../carte/situation.mjs';
import { carteVerifiee } from '../carte/firmware.mjs';
import { lienSerie } from '../carte/lien.mjs';
import { LienUdev } from '../carte/LienUdev.jsx';
import { phraseDeConnexion } from '../carte/phrases.mjs';
import {
  FIRMWARE,
  PILOTES_V1AB,
  URLS,
  carteChangee,
  editeurOccupe,
  libererPourPreparation,
  useCarte,
} from '../carte/useCarte.js';
import { TEXTES } from '../textes/fr.mjs';
import { CarteEnCours } from './CarteEnCours.jsx';
import { Recapitulatif } from './Recapitulatif.jsx';
import { creerCopiesZone } from './copiesZone.mjs';
import { abonnerPreparation, course, parcours, preparationEnCours } from './course.mjs';
import { pastillePreparation, preparerCarte, vueInitiale } from './preparation.mjs';
import { CLE_SERIE, coordonnerSerie, stockageLocal } from './serie.mjs';

const base = import.meta.env.BASE_URL;
const LOGO = `${base}logo.svg`;

// What the board should have: DAPLink and radio stack (epinglage/, as for the
// lines of the editor), MicroPython (epinglage/firmware.json).
const EPINGLES = Object.freeze({
  ...__EPINGLES_CARTE__,
  micropython: { version: FIRMWARE.version, url: URLS.firmware },
});

// Files served by the site (scripts/telecharger-firmware.mjs).
const URLS_PILE = Object.freeze({
  operateur: `${base}pile-radio/operateur.hex`,
  installation: `${base}pile-radio/installation.hex`,
  index: `${base}pile-radio/index.json`,
  daplink: `${base}daplink/firmware.json`,
  dapjs: URLS.dapjs,
});

// MicroPython is installed only if its file is the pinned one (sha256).
const carteMicroPython = carteVerifiee(carte, { sha256: FIRMWARE.sha256 });

function stockageMemoire() {
  let contenu = null;
  return {
    lire: () => contenu,
    ecrire: (o) => {
      contenu = o;
    },
  };
}

function stockageDeLaPage() {
  try {
    return stockageLocal(window.localStorage);
  } catch {
    return stockageMemoire();
  }
}

// Read at each use: access to it may be refused, or change.
const copiesZone = (numero) => {
  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    // No copy can be kept.
  }
  return creerCopiesZone(storage)(numero);
};

// Development flag, for the full test on a real board: with
// localStorage['steami-pile-radio-forcer'] === '1', the radio stack step is
// entered and the stack installed even when it is up to date (forcer of the
// parcours). No interface for it.
const CLE_FORCER = 'steami-pile-radio-forcer';
function forcerPile() {
  try {
    return window.localStorage.getItem(CLE_FORCER) === '1';
  } catch {
    return false;
  }
}

// The REPL of this screen, one per connection: an exchange left by a board
// unplugged must not reach the next one.
let replActuel = null;
function replCourant() {
  if (!replActuel) {
    const lien = lienSerie(carte);
    replActuel = { lien, repl: creerRepl(lien) };
  }
  return replActuel.repl;
}
function oublierRepl() {
  replActuel?.lien.couper();
  replActuel = null;
}

// Nothing may start on the board while a board is prepared, while the radio
// stack parcours holds it (after DELETE, the board must not be cut), or while
// the editor holds it (Envoyer, its files, a question: situation.mjs).
const occupee = () =>
  course.etat.active || pileOccupee(parcours.etat) || carte.etat.occupee || editeurOccupe();

// For the editor (App.jsx): its board actions wait.
export const usePreparationEnCours = () =>
  useSyncExternalStore(abonnerPreparation, preparationEnCours, () => false);

// Leaving #preparer (App.jsx, on a change of the address): never during an
// installation; otherwise only once confirmed, the board left « inachevée ».
export function peutQuitterPreparer() {
  if (!course.etat.active) return true;
  if (course.etat.installation || pileOccupee(parcours.etat)) return false;
  return window.confirm(TEXTES.quitterPreparation);
}

export function Preparer() {
  const liaison = useCarte();
  const { navigateur, webusb, etatCarte, etatSession } = liaison;
  const [coordination] = useState(() => coordonnerSerie({ stockage: stockageDeLaPage() }));
  const { serie } = coordination;
  const etatSerie = useSyncExternalStore(serie.abonner, () => serie.etat);
  const lectureSeule = useSyncExternalStore(serie.abonner, () => serie.lectureSeule);
  const [verrouVerifie, setVerrouVerifie] = useState(false);
  const etatPile = useSyncExternalStore(parcours.abonner, () => parcours.etat);
  const [vue, setVue] = useState(null);
  const [question, setQuestion] = useState(null);
  const etatCourse = useSyncExternalStore(course.abonner, () => course.etat);
  const enCours = etatCourse.active;
  // Between a click and the start of the preparation (the connection).
  const enCoursRef = useRef(false);
  // The editor did not leave the board in time (libererPourPreparation).
  const [refus, setRefus] = useState(false);
  // The main button, which takes the focus once the board is disconnected.
  const principal = useRef(null);

  useEffect(() => {
    let actif = true;
    coordination.pret.then(() => {
      if (actif) setVerrouVerifie(true);
    });
    const surStockage = (e) => {
      if ((e.key === CLE_SERIE || e.key === null) && serie.lectureSeule) serie.relire();
    };
    window.addEventListener('storage', surStockage);
    return () => {
      actif = false;
      window.removeEventListener('storage', surStockage);
      coordination.fermer();
    };
  }, [coordination, serie]);

  useEffect(() => {
    if (!etatCarte.connectee) oublierRepl();
  }, [etatCarte.connectee]);

  // The view left during a preparation: the run stops at its next step, and a
  // question it waits for (the DAPLink steps) is released: « inachevée ».
  useEffect(
    () => () => {
      if (!course.etat.active) return;
      course.abandon = true;
      course.repondre?.('quittee');
    },
    [],
  );

  // Installing: closing or reloading the page would cut it. The browser asks.
  const installation = etatCourse.installation;
  useEffect(() => {
    if (!installation) return undefined;
    const retenir = (evenement) => {
      evenement.preventDefault();
      evenement.returnValue = '';
    };
    window.addEventListener('beforeunload', retenir);
    return () => window.removeEventListener('beforeunload', retenir);
  }, [installation]);

  const demander = useCallback(
    (type, donnees) =>
      new Promise((resoudre) => {
        const repondre = (reponse) => {
          course.repondre = null;
          setQuestion(null);
          resoudre(reponse);
        };
        course.repondre = repondre;
        setQuestion({ type, donnees, repondre });
      }),
    [],
  );

  async function preparer() {
    const numero = carte.numeroSerie;
    course.abandon = false;
    course.changer({ active: true, installation: false });
    setVue(vueInitiale(numero));
    try {
      await preparerCarte({
        carte,
        installerFirmware: (id, url) => carteMicroPython.flasherFirmware(id, url),
        repl: replCourant,
        pilotes: PILOTES_V1AB,
        epingles: EPINGLES,
        parcoursPile: parcours,
        depsPile: { urls: URLS_PILE },
        serie,
        copiesZone,
        demander,
        changer: (v) => {
          course.changer({ installation: v.installation });
          setVue(v);
        },
        forcer: forcerPile(),
        abandon: () => course.abandon,
      });
    } catch {
      // Unexpected: the board ends « échec », nothing left waiting.
      const raison = TEXTES.raisonInattendue;
      try {
        serie.noterResultat(numero, { resultat: 'echec', raison });
      } catch {
        // The summary shows it « inachevée » after a reload.
      }
      setVue((v) => ({
        ...(v ?? vueInitiale(numero)),
        etape: 'fini',
        installation: false,
        resultat: 'echec',
        raison,
      }));
    } finally {
      course.repondre = null;
      course.changer({ active: false, installation: false });
      // The board connected may have changed: the editor reads it again.
      carteChangee();
    }
  }

  // A new connection: the board connected so far is released first, unless it
  // is kept (the first board of the series, connected on arrival).
  async function connecter({ garder = false } = {}) {
    if (garder && carte.etat.connectee) return true;
    oublierRepl();
    if (carte.etat.connectee) await carte.deconnecter();
    await liaison.connecter();
    return carte.etat.connectee;
  }

  async function connecterEtPreparer(options) {
    if (serie.lectureSeule || enCoursRef.current || occupee()) return;
    enCoursRef.current = true;
    setRefus(false);
    try {
      // The program of the student is stopped, and the editor must have left
      // the board: never two REPL on the same serial port.
      if (!(await libererPourPreparation())) {
        setRefus(true);
        return;
      }
      if (!(await connecter(options))) return;
    } finally {
      enCoursRef.current = false;
    }
    await preparer();
  }

  function commencer() {
    if (serie.lectureSeule) return;
    serie.commencer();
    connecterEtPreparer({ garder: true });
  }

  // After the DAPLink steps: the browser needs a click to choose the board.
  async function reconnecter() {
    if (question?.type !== 'daplink' || carte.etat.occupee) return;
    if (await connecter()) question.repondre('reconnectee');
  }

  // Between two boards: another tool (mpremote, another tab) can take it.
  async function deconnecter() {
    if (enCoursRef.current || occupee()) return;
    oublierRepl();
    await liaison.deconnecter();
    principal.current?.focus();
  }

  function nouvelleSerie() {
    serie.nouvelleSerie();
    setVue(null);
  }

  const absent = webusb ? null : TEXTES.carteInaccessible[navigateur];
  const pastille = pastillePreparation(vue, statutBandeau(etatCarte, etatSession));
  // The button to use again on this screen, for the message of the connection.
  const action =
    question?.type === 'daplink'
      ? TEXTES.reconnecterCarte
      : etatSerie.commencee
        ? TEXTES.connecterCarte
        : TEXTES.commencerSerie;
  const erreurConnexion = !etatCarte.connexion && phraseDeConnexion(etatCarte, { bouton: action });
  // Read at each render: the radio stack parcours and the course re-render it.
  const editeurPrend = !enCours && sessionOccupee(etatSession);
  const connexionPossible =
    webusb &&
    !lectureSeule &&
    !enCours &&
    !pileOccupee(etatPile) &&
    !etatCarte.occupee &&
    !editeurPrend;
  const attendues = {
    daplink: EPINGLES.daplink?.release,
    pile: EPINGLES.pile?.version,
    micropython: EPINGLES.micropython.version,
  };

  return (
    <div className="application preparer">
      <header className="bandeau">
        <div className="marque">
          <img className="marque-logo" src={LOGO} alt="" />
          <span className="marque-nom">{TEXTES.marque}</span>
          <span className="marque-suite">{TEXTES.marqueSuite}</span>
        </div>
        <h1 className="preparer-titre">{TEXTES.preparerTitre}</h1>
        <div className="bandeau-espace" />
        <div className={`etat-carte etat-carte-${pastille.classe}`}>
          <span className="etat-carte-point" aria-hidden="true" />
          {pastille.texte}
        </div>
        {enCours ? (
          <span className="retour-bloque">
            <span className="preparer-note" id="retour-impossible">
              {TEXTES.retourImpossible}
            </span>
            <button
              type="button"
              className="bouton bouton-bordure"
              disabled
              aria-describedby="retour-impossible"
            >
              {TEXTES.retourEditeur}
            </button>
          </span>
        ) : (
          <a className="bouton bouton-bordure lien-retour" href="#">
            {TEXTES.retourEditeur}
          </a>
        )}
      </header>
      <main className="preparer-corps">
        <section className="preparer-depart" aria-label={TEXTES.preparerTitre}>
          <p>{TEXTES.preparerIntro}</p>
          <p className="preparer-effacement">{TEXTES.preparerEffacement}</p>
          {absent && <p className="preparer-erreur">{absent}</p>}
          {verrouVerifie && lectureSeule && (
            <p className="preparer-erreur" role="status">
              {coordination.exclusiviteInconnue
                ? TEXTES.preparerExclusiviteInconnue
                : TEXTES.preparerOuvertAilleurs}
            </p>
          )}
          <div className="preparer-actions">
            {!etatSerie.commencee && (
              <button
                ref={principal}
                type="button"
                className="bouton bouton-principal"
                onClick={commencer}
                disabled={!connexionPossible}
              >
                {TEXTES.commencerSerie}
              </button>
            )}
            {etatSerie.commencee && !enCours && (
              <button
                ref={principal}
                type="button"
                className="bouton bouton-principal"
                onClick={() => connecterEtPreparer()}
                disabled={!connexionPossible}
              >
                {TEXTES.connecterCarte}
              </button>
            )}
            {etatCarte.connectee && !enCours && (
              <button
                type="button"
                className="bouton bouton-bordure"
                onClick={deconnecter}
                disabled={!connexionPossible}
              >
                {TEXTES.deconnecter}
              </button>
            )}
          </div>
          {(editeurPrend || (refus && !enCours)) && (
            <p className="preparer-erreur" role="status">
              {TEXTES.preparerEditeurOccupe}
            </p>
          )}
          {erreurConnexion && (!enCours || question?.type === 'daplink') && (
            <p className="preparer-erreur" role="alert">
              {erreurConnexion} <LienUdev raison={etatCarte.raison} />
            </p>
          )}
        </section>
        {vue && (
          <CarteEnCours
            vue={vue}
            attendues={attendues}
            question={question}
            decompte={etatPile.decompte}
            onReconnecter={reconnecter}
            reconnexionPossible={!etatCarte.occupee}
          />
        )}
        {etatSerie.commencee && (
          <Recapitulatif
            cartes={etatSerie.cartes}
            bloque={enCours || lectureSeule}
            onNouvelleSerie={nouvelleSerie}
          />
        )}
      </main>
    </div>
  );
}
