// The link to the board, for the whole application: it lives in App, above
// the layout, because hiding a panel unmounts it. Everything that talks to the
// board comes from @steamicc/board-connection; this hook only wires it to
// React.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import {
  SESSION_INITIALE,
  peutArreter,
  sessionMicroPython,
} from '@steamicc/board-connection/deroulement';
import {
  ID_EDITEUR,
  arreterEssai,
  carteOccupee,
  deconnecterCarte,
  dependancesEssai,
  enEchange,
  essayerProjet,
  peutArreterEssai,
  replSuivi,
  signalerPerte,
} from './essai.mjs';
import { preparationEnCours } from '../preparer/course.mjs';
import { creerBibliotheques } from './bibliotheques.mjs';
import { avecReprise, surveillerBoucle } from './boucle.mjs';
import { capturer } from './capture.mjs';
import { envoyerSurCarte } from './envoi.mjs';
import { lireDeLaCarte, listerCarte, supprimerDeLaCarte, toutLire } from './fichiersCarte.mjs';
import { carteVerifiee } from './firmware.mjs';
import { HISTORIQUE_VIDE, ajouter, descendre, monter, proposer } from './historique.mjs';
import { creerJournal, sessionAvecJournal } from './journal.mjs';
import { creerCourbes } from '../courbes/donnees.mjs';
import { lienSerie } from './lien.mjs';
import { libererEditeur, sessionOccupee } from './occupation.mjs';
import { creerSuiviCarte, relireConnexion, suivreConnexion } from './radio.mjs';
import { etatNavigateur } from './navigateur.mjs';
import { creerSaisie, nettoyer } from './saisie.mjs';
import { surveillerReset } from './reset.mjs';

const courbes = creerCourbes();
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

// One REPL per connection, created through the session by the first action and
// used by all of them.
const nouveauRepl = () => {
  lien = lienSerie(carte);
  return avecReprise(replSuivi(lien, session), { carte, session, surveillance });
};

const dependances = dependancesEssai({
  carte: carteVerifiee(carte, {
    sha256: FIRMWARE.sha256,
    avantFlash: () => session.retenir({ flash: null, boucle: false, repriseRatee: false }),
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
    const attend = peutArreter(etatSession) || ['arret', 'question'].includes(etatSession.etape);
    if (partie || attend) signalerPerte(session);
  }, [etatCarte.connectee, etatSession]);

  // A board connected (by « Connecter la carte » or by an action) gets its
  // DAPLink read once; a board gone forgets its lines.
  useEffect(() => {
    suivreConnexion(suivi, carte);
  }, [etatCarte.connectee]);

  // Installing: closing or reloading the page would cut the flash and leave
  // the board without firmware. Sending: only a part of the project would be
  // there. The browser asks first.
  const aFinir =
    etatSession.etape === 'installation' ||
    (enEchange(etatSession) && etatSession.tache?.type === 'envoi');
  useEffect(() => {
    if (!aFinir) return undefined;
    const retenir = (evenement) => {
      evenement.preventDefault();
      evenement.returnValue = '';
    };
    window.addEventListener('beforeunload', retenir);
    return () => window.removeEventListener('beforeunload', retenir);
  }, [aFinir]);

  const essayer = useCallback((projet) => essayerProjet(projet, dependances), []);
  const envoyer = useCallback((projet) => envoyerSurCarte(projet, dependances), []);
  const arreter = useCallback(() => arreterEssai(session), []);
  const connecter = useCallback(async () => {
    const etats = { etatCarte: carte.etat, etatSession: session.etat };
    if (carte.etat.connectee || carteOccupee(etats)) return;
    // A new connection restarts the board: its state is unknown, the next
    // run starts from a reset, with a new REPL. The messages of the last run
    // are over too, and so is « Continuer sans mettre à jour » (another board, maybe).
    session.oublierRepl();
    session.retenir({
      programmeLance: true,
      installationReportee: false,
      message: null,
      erreur: null,
      remis: null,
    });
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
    session.retenir({ message: null, erreur: null, remis: null });
  }, []);
  const effacerConsole = useCallback(() => {
    journal.vider();
    session.retenir({ traceback: null, traceConsole: null });
  }, []);

  // The line typed in the console, and the ones before it.
  const [ligne, setLigne] = useState({
    historique: HISTORIQUE_VIDE,
    texte: '',
    proposition: null,
  });
  const proposition = etatSession.saisie === 'bloc' ? (etatSession.proposition ?? null) : null;
  if (ligne.proposition !== proposition) setLigne(proposer(ligne, proposition));
  const envoyerLigne = useCallback(async (texte, vue) => {
    // Emptied at once, not to lose what is typed while it leaves.
    setLigne((l) => ({ ...l, historique: ajouter(l.historique, texte), texte: '' }));
    if (await saisie.envoyerLigne(texte, vue)) return;
    // Refused: it comes back, unless another one was started.
    setLigne((l) => (l.texte === '' ? { ...l, texte } : l));
  }, []);

  return {
    // 'ok', 'absent' (no WebUSB) or 'iframe'.
    navigateur,
    webusb: navigateur === 'ok',
    etatCarte,
    etatSession,
    essayerProjet: essayer,
    envoyerProjet: envoyer,
    arreter,
    arretPossible: peutArreterEssai(session),
    connecter,
    deconnecter,
    repondre: session.repondre,
    oublierMessages,
    effacerConsole,
    fichiers: ACTIONS_FICHIERS,
    analyseur: { capturer: capturerAnalyse, ...analyse },
    saisie: {
      texte: ligne.texte,
      onTexte: (texte) => setLigne((l) => ({ ...l, texte: nettoyer(texte) })),
      onMonter: () => setLigne((l) => ({ ...l, ...monter(l.historique, l.texte) })),
      onDescendre: () => setLigne((l) => ({ ...l, ...descendre(l.historique, l.texte) })),
      onEnvoyer: (texte) => envoyerLigne(texte, ligne.proposition),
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
  if (!sessionOccupee(session.etat)) {
    session.oublierRepl();
    session.retenir({
      programmeLance: true,
      installationReportee: false,
      message: null,
      erreur: null,
      remis: null,
    });
  }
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
