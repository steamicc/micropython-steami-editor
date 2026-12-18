// « Préparer les cartes » (#preparer): a teacher prepares a series of boards,
// one after another. Its own view, without the panels of the editor; the
// project of the student is not touched. The link to the board is the editor's
// (useCarte): a board connected on arrival is the first of the series.
// The sequence of one board is preparation.mjs; the series, serie.mjs.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { carte } from '@steamicc/board-connection/carte';
import { creerParcoursPile } from '@steamicc/board-connection/pile-radio';
import { creerRepl } from '@steamicc/board-connection/repl';
import { statutBandeau } from '../carte/essai.mjs';
import { carteVerifiee } from '../carte/firmware.mjs';
import { lienSerie } from '../carte/lien.mjs';
import { FIRMWARE, URLS, useCarte } from '../carte/useCarte.js';
import { TEXTES } from '../textes/fr.mjs';
import { CarteEnCours } from './CarteEnCours.jsx';
import { Recapitulatif } from './Recapitulatif.jsx';
import { preparerCarte, vueInitiale } from './preparation.mjs';
import { creerSerie, stockageLocal } from './serie.mjs';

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

// One radio stack parcours for the page (the package exports none).
const parcours = creerParcoursPile();

function stockageMemoire() {
  let contenu = null;
  return {
    lire: () => contenu,
    ecrire: (o) => {
      contenu = o;
    },
  };
}

// The series, kept in the browser until « Nouvelle série ».
let serieModule = null;
function laSerie() {
  if (!serieModule) {
    let stockage;
    try {
      stockage = stockageLocal(window.localStorage);
    } catch {
      stockage = stockageMemoire();
    }
    serieModule = creerSerie(stockage);
  }
  return serieModule;
}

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

export function Preparer() {
  const liaison = useCarte();
  const { navigateur, webusb, etatCarte, etatSession } = liaison;
  const serie = laSerie();
  const etatSerie = useSyncExternalStore(serie.abonner, () => serie.etat);
  const etatPile = useSyncExternalStore(parcours.abonner, () => parcours.etat);
  const [vue, setVue] = useState(null);
  const [question, setQuestion] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const enCoursRef = useRef(false);
  // A program of the editor still running holds the REPL: stopped first.
  const arreterProgramme = liaison.arretPossible ? liaison.arreter : null;

  useEffect(() => {
    if (!etatCarte.connectee) oublierRepl();
  }, [etatCarte.connectee]);

  // Installing: closing or reloading the page would cut it. The browser asks.
  const installation = Boolean(vue?.installation);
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
        setQuestion({
          type,
          donnees,
          repondre: (reponse) => {
            setQuestion(null);
            resoudre(reponse);
          },
        });
      }),
    [],
  );

  async function preparer() {
    enCoursRef.current = true;
    setEnCours(true);
    setVue(vueInitiale(carte.numeroSerie));
    try {
      if (arreterProgramme) await arreterProgramme();
      await preparerCarte({
        carte,
        installerFirmware: (id, url) => carteMicroPython.flasherFirmware(id, url),
        repl: replCourant,
        epingles: EPINGLES,
        parcoursPile: parcours,
        depsPile: { urls: URLS_PILE },
        serie,
        demander,
        changer: setVue,
        forcer: forcerPile(),
      });
    } finally {
      enCoursRef.current = false;
      setEnCours(false);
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
    if (enCoursRef.current || carte.etat.occupee) return;
    enCoursRef.current = true;
    try {
      if (!(await connecter(options))) return;
    } finally {
      enCoursRef.current = false;
    }
    await preparer();
  }

  function commencer() {
    serie.commencer();
    connecterEtPreparer({ garder: true });
  }

  // After the DAPLink steps: the browser needs a click to choose the board.
  async function reconnecter() {
    if (question?.type !== 'daplink' || carte.etat.occupee) return;
    if (await connecter()) question.repondre('reconnectee');
  }

  function nouvelleSerie() {
    serie.nouvelleSerie();
    setVue(null);
  }

  const absent = webusb ? null : TEXTES.carteInaccessible[navigateur];
  const statut = statutBandeau(etatCarte, etatSession);
  const erreurConnexion = !etatCarte.connexion && etatCarte.erreur;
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
        <div className={`etat-carte etat-carte-${statut}`}>
          <span className="etat-carte-point" aria-hidden="true" />
          {TEXTES.etatsCarte[statut]}
        </div>
        <a className="bouton bouton-bordure lien-retour" href="#">
          {TEXTES.retourEditeur}
        </a>
      </header>
      <main className="preparer-corps">
        <section className="preparer-depart" aria-label={TEXTES.preparerTitre}>
          <p>{TEXTES.preparerIntro}</p>
          <p className="preparer-effacement">{TEXTES.preparerEffacement}</p>
          {absent && <p className="preparer-erreur">{absent}</p>}
          <div className="preparer-actions">
            {!etatSerie.commencee && (
              <button
                type="button"
                className="bouton bouton-principal"
                onClick={commencer}
                disabled={!webusb || enCours}
              >
                {TEXTES.commencerSerie}
              </button>
            )}
            {etatSerie.commencee && !enCours && (
              <button
                type="button"
                className="bouton bouton-principal"
                onClick={() => connecterEtPreparer()}
                disabled={!webusb || etatCarte.occupee}
              >
                {TEXTES.connecterCarte}
              </button>
            )}
          </div>
          {erreurConnexion && (!enCours || question?.type === 'daplink') && (
            <p className="preparer-erreur" role="alert">
              {erreurConnexion}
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
            bloque={enCours}
            onNouvelleSerie={nouvelleSerie}
          />
        )}
      </main>
    </div>
  );
}
