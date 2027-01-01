// The link to the board, for the whole application: it lives in App, above
// the layout, because hiding a panel unmounts it. Everything that talks to the
// board comes from @steamicc/board-connection; this hook only wires it to
// React.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import { SESSION_INITIALE, sessionMicroPython } from '@steamicc/board-connection/deroulement';
import {
  ID_EDITEUR,
  arreterEssai,
  deconnecterCarte,
  dependancesEssai,
  essayerProjet,
  replSuivi,
  signalerPerte,
} from './essai.mjs';
import {
  aFinirAvantDeFermer,
  arretEnCours,
  attendLaCarte,
  carteOccupee,
  peutArreterEssai,
  sessionOccupee,
} from './situation.mjs';
import { preparationEnCours } from '../preparer/course.mjs';
import { creerBibliotheques } from './bibliotheques.mjs';
import { avecReprise, surveillerBoucle } from './boucle.mjs';
import { capturer } from './capture.mjs';
import { envoyerSurCarte } from './envoi.mjs';
import {
  lireDeLaCarte,
  listerCarte,
  restaurerCarte,
  supprimerDeLaCarte,
  toutLire,
} from './fichiersCarte.mjs';
import { carteVerifiee } from './firmware.mjs';
import { creerJournal, sessionAvecJournal } from './journal.mjs';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { creerObservation } from '../observation/observation.mjs';
import { lienSerie } from './lien.mjs';
import { libererEditeur } from './occupation.mjs';
import { creerSuiviCarte, relireConnexion, suivreConnexion } from './radio.mjs';
import { etatNavigateur } from './navigateur.mjs';
import { creerSaisie } from './saisie.mjs';
import {
  effacerErreurs,
  oublierCarte,
  oublierMessages as finirMessages,
  oublierProgramme,
} from './passages.mjs';
import { surveillerReset } from './reset.mjs';
import { useLigne } from './useLigne.js';

const courbes = creerCourbes();
// The observation of a line of the program (observation.mjs), and who follows it.
const abonnesObservation = new Set();
const observation = creerObservation({
  surChangement: () => abonnesObservation.forEach((fn) => fn()),
});
function abonnerObservation(fn) {
  abonnesObservation.add(fn);
  return () => abonnesObservation.delete(fn);
}
const journal = creerJournal();
// The serial port of the current connection: cut with it.
let lien = null;
const session = sessionAvecJournal(sessionMicroPython, journal, {
  surOubli: () => lien?.couper(),
  courbes,
});

const surveillance = surveillerBoucle({ carte, session });
// A Reset button pressed while a program runs (reset.mjs).
surveillerReset({ carte, session });

// The firmware pinned in epinglage/firmware.json (vite.config.mjs).
export const FIRMWARE = __FIRMWARE__;

const base = import.meta.env.BASE_URL;
export const URLS = Object.freeze({
  dapjs: `${base}vendor/dap.umd.js`,
  firmware: `${base}firmware/${FIRMWARE.fichier}`,
});

// The DAPLink and the radio stack pinned (epinglage/daplink.json and
// pile-radio.json, vite.config.mjs), and what each connection learns of the
// board, for the lines under the code (radio.mjs).
const suivi = creerSuiviCarte(__EPINGLES_CARTE__);

// The libraries served beside the firmware (bibliotheques.mjs).
const bibliotheques = creerBibliotheques({
  connues: __BIBLIOTHEQUES__,
  base: `${base}bibliotheques/`,
  version: FIRMWARE.version,
});

// The drivers of the V1a and V1b boards, for « Préparer les cartes »: null while the
// pinned firmware holds them.
export const PILOTES_V1AB = bibliotheques.pilotes;

// One REPL per connection, created through the session by the first action and
// used by all of them.
const nouveauRepl = () => {
  lien = lienSerie(carte);
  return avecReprise(replSuivi(lien, session), { carte, session, surveillance });
};

const dependances = dependancesEssai({
  carte: carteVerifiee(carte, {
    sha256: FIRMWARE.sha256,
    avantFlash: () => oublierProgramme(session),
    surCoupure: () => session.retenir({ installationCoupee: true }),
  }),
  session,
  creerRepl: nouveauRepl,
  version: FIRMWARE.version,
  urls: URLS,
  suivi,
  bibliotheques,
  pileOccupee: preparationEnCours,
});

const saisie = creerSaisie({ carte, session, journal, creerRepl: nouveauRepl });

// The files of the board (fichiersCarte.mjs).
const ACTIONS_FICHIERS = Object.freeze({
  lister: () => listerCarte(dependances),
  lire: (nom) => lireDeLaCarte(nom, dependances),
  toutLire: () => toutLire(dependances),
  restaurer: (fichiers, options) => restaurerCarte(fichiers, dependances, options),
  supprimer: (nom) => supprimerDeLaCarte(nom, dependances),
});

export function useCarte() {
  const navigateur = useMemo(() => etatNavigateur(), []);
  // Read early: a first run then waits for nothing.
  useEffect(() => {
    if (navigateur === 'ok') bibliotheques.precharger();
  }, [navigateur]);
  // Subscribing to the board also keeps it connected (carte.mjs releases it
  // when nobody listens any more).
  const etatCarte = useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );
  const etatSession = useSyncExternalStore(
    session.abonner,
    () => session.etat,
    () => SESSION_INITIALE,
  );
  const observee = useSyncExternalStore(
    abonnerObservation,
    () => observation.etat,
    () => null,
  );
  const sortie = useSyncExternalStore(
    journal.abonner,
    () => journal.texte,
    () => '',
  );

  // The board left (unplugged, released) while a program, a stop or a
  // question waited for it: the run ends with a message. Its REPL is
  // forgotten in every case: the next connection gets a new one.
  const connecteeAvant = useRef(etatCarte.connectee);
  useEffect(() => {
    const partie = connecteeAvant.current && !etatCarte.connectee;
    connecteeAvant.current = etatCarte.connectee;
    if (etatCarte.connectee) return;
    if (partie) observation.abandonner('perdue');
    if (partie || attendLaCarte(etatSession)) signalerPerte(session);
  }, [etatCarte.connectee, etatSession]);

  // A board connected (by « Connecter la carte » or by an action) gets its
  // DAPLink read once; a board gone forgets its lines.
  useEffect(() => {
    suivreConnexion(suivi, carte);
  }, [etatCarte.connectee]);

  // Installing: closing or reloading the page would cut the flash and leave
  // the board without firmware. Sending: only a part of the project would be
  // there. The browser asks first.
  const aFinir = aFinirAvantDeFermer(etatSession);
  useEffect(() => {
    if (!aFinir) return undefined;
    const retenir = (evenement) => {
      evenement.preventDefault();
      evenement.returnValue = '';
    };
    window.addEventListener('beforeunload', retenir);
    return () => window.removeEventListener('beforeunload', retenir);
  }, [aFinir]);

  const essayer = useCallback(
    (projet, ligne = null, surDepart, bus) =>
      essayerProjet(projet, dependances, { observation, ligne, bus, surDepart }),
    [],
  );
  const envoyer = useCallback((projet) => envoyerSurCarte(projet, dependances), []);
  const arreter = useCallback(() => arreterEssai(session), []);
  const connecter = useCallback(async () => {
    const etats = { etatCarte: carte.etat, etatSession: session.etat };
    if (carte.etat.connectee || carteOccupee(etats)) return;
    // A new connection restarts the board.
    oublierCarte(session);
    await carte.connecter(ID_EDITEUR, URLS.dapjs);
    suivreConnexion(suivi, carte);
  }, []);
  // The logic analyser: the last capture that worked stays until the next one.
  // ancienne: another one was started since, and gave nothing (yet).
  const [analyse, setAnalyse] = useState({ capture: null, enCours: false, ancienne: false });
  const captureEnCours = useRef(false);
  const capturerAnalyse = useCallback(async (reglages) => {
    if (captureEnCours.current) return;
    captureEnCours.current = true;
    setAnalyse((a) => ({ ...a, enCours: true }));
    try {
      // The errors are shown by MessagesCarte; a failed capture keeps the last good one.
      const { fin, valeur } = await capturer(reglages, dependances);
      setAnalyse((a) => ({
        capture: valeur ?? a.capture,
        enCours: false,
        ancienne: valeur ? false : a.ancienne || fin !== 'occupe',
      }));
    } finally {
      captureEnCours.current = false;
      setAnalyse((a) => (a.enCours ? { ...a, enCours: false } : a));
    }
  }, []);
  const deconnecter = useCallback(() => deconnecterCarte({ carte, session }), []);
  // Before a run in the simulator: what the last action on the board said is over.
  const oublierMessages = useCallback(() => {
    if (sessionOccupee(session.etat) || peutArreterEssai(session)) return;
    finirMessages(session);
  }, []);
  const ignorerReprise = useCallback(() => {
    session.retenir({ envoiInterrompu: null });
  }, []);
  const effacerConsole = useCallback(() => {
    journal.vider();
    effacerErreurs(session);
  }, []);

  const proposition = etatSession.saisie === 'bloc' ? (etatSession.proposition ?? null) : null;
  const ligne = useLigne(proposition, saisie.envoyerLigne);

  return {
    // 'ok', 'absent' (no WebUSB) or 'iframe'.
    navigateur,
    webusb: navigateur === 'ok',
    etatCarte,
    etatSession,
    numeroSerie: carte.numeroSerie,
    numeroSerieActuel: () => (carte.etat.connectee ? carte.numeroSerie : null),
    essayerProjet: essayer,
    observation: observee,
    envoyerProjet: envoyer,
    ignorerReprise,
    arreter,
    arretPossible: peutArreterEssai(session),
    arretEnCours: arretEnCours(session),
    connecter,
    deconnecter,
    repondre: session.repondre,
    oublierMessages,
    effacerConsole,
    fichiers: ACTIONS_FICHIERS,
    analyseur: { capturer: capturerAnalyse, ...analyse },
    saisie: {
      ...ligne,
      onCtrlC: saisie.interrompre,
      onCtrlD: saisie.redemarrer,
    },
    sortie,
    generation: journal.generation,
    courbes,
    repl: etatCarte.connectee ? session.obtenirRepl(nouveauRepl) : null,
  };
}

// « Préparer les cartes » (#preparer) and the editor share the board.
// The editor holds it (a run being prepared, a question, files, a line typed).
export const editeurOccupe = () => sessionOccupee(session.etat);

// Before a preparation: false while the editor holds the board; otherwise the
// program of the student is stopped and the editor left at rest (occupation.mjs).
export const libererPourPreparation = () =>
  libererEditeur({
    session,
    suivi,
    peutArreter: () => peutArreterEssai(session),
    arreter: () => arreterEssai(session),
  });

// After a preparation of the board connected (another radio stack, MicroPython,
// DAPLink, with the same connection): as after a new connection, the next run
// starts from a reset with a new REPL, the messages of the last run and
// « Continuer sans mettre à jour » are over, and the DAPLink and the radio are
// read again (radio.mjs).
export function carteChangee() {
  if (!sessionOccupee(session.etat)) oublierCarte(session);
  return relireConnexion(suivi, carte);
}

// The lines on the DAPLink and the radio stack of the board connected:
// { lignes: ['daplink' | 'pile-radio'], fermer(ligne) }.
export function useAvertissementsCarte() {
  const lignes = useSyncExternalStore(
    suivi.abonner,
    () => suivi.avertissements,
    () => [],
  );
  return { lignes, fermer: suivi.fermer };
}
