// The link to the board, for the whole application: it lives in App, above
// the layout, because hiding a panel unmounts it. Everything that talks to the
// board comes from @steamicc/board-connection; this hook only wires it to
// React.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import {
  SESSION_INITIALE,
  peutArreter,
  sessionMicroPython,
  signalerDeconnexion,
} from '@steamicc/board-connection/deroulement';
import {
  ID_EDITEUR,
  arreterEssai,
  deconnecterCarte,
  dependancesEssai,
  essayerProjet,
  peutArreterEssai,
  replSuivi,
} from './essai.mjs';
import { carteVerifiee } from './firmware.mjs';
import { creerJournal, sessionAvecJournal } from './journal.mjs';
import { etatNavigateur } from './navigateur.mjs';

const journal = creerJournal();
const session = sessionAvecJournal(sessionMicroPython, journal);

// The firmware pinned in epinglage/firmware.json (vite.config.mjs).
export const FIRMWARE = __FIRMWARE__;

const base = import.meta.env.BASE_URL;
export const URLS = Object.freeze({
  dapjs: `${base}vendor/dap.umd.js`,
  firmware: `${base}firmware/${FIRMWARE.fichier}`,
});

// One REPL per connection: essayer() creates it through the session, and the
// later features (files of the board, interactive console) reuse it.
const nouveauRepl = () =>
  replSuivi(
    {
      ecrire: (octets) => carte.ecrireSerie(octets),
      ecouter: (fn) => carte.ecouterSerie(fn),
    },
    session,
  );

const dependances = dependancesEssai({
  carte: carteVerifiee(carte, {
    sha256: FIRMWARE.sha256,
    surCoupure: () => session.retenir({ installationCoupee: true }),
  }),
  session,
  creerRepl: nouveauRepl,
  version: FIRMWARE.version,
  urls: URLS,
});

export function useCarte() {
  const navigateur = useMemo(() => etatNavigateur(), []);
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
    if (partie || attend) signalerDeconnexion(session);
  }, [etatCarte.connectee, etatSession]);

  // Installing: closing or reloading the page would cut the flash and leave
  // the board without firmware. The browser asks first.
  const installation = etatSession.etape === 'installation';
  useEffect(() => {
    if (!installation) return undefined;
    const retenir = (evenement) => {
      evenement.preventDefault();
      evenement.returnValue = '';
    };
    window.addEventListener('beforeunload', retenir);
    return () => window.removeEventListener('beforeunload', retenir);
  }, [installation]);

  const essayer = useCallback((projet) => essayerProjet(projet, dependances), []);
  const arreter = useCallback(() => arreterEssai(session), []);
  const connecter = useCallback(async () => {
    if (carte.etat.connectee || carte.etat.occupee) return;
    // A new connection restarts the board: its state is unknown, the next
    // run starts from a reset, with a new REPL. The messages of the last run
    // are over too.
    session.oublierRepl();
    session.retenir({ programmeLance: true, message: null, erreur: null });
    await carte.connecter(ID_EDITEUR, URLS.dapjs);
  }, []);
  const deconnecter = useCallback(() => deconnecterCarte({ carte, session }), []);
  const effacerConsole = useCallback(() => {
    journal.vider();
    session.retenir({ traceback: null });
  }, []);

  return {
    // 'ok', 'absent' (no WebUSB) or 'iframe'.
    navigateur,
    webusb: navigateur === 'ok',
    etatCarte,
    etatSession,
    essayerProjet: essayer,
    arreter,
    arretPossible: peutArreterEssai(session),
    connecter,
    deconnecter,
    repondre: session.repondre,
    effacerConsole,
    sortie,
    generation: journal.generation,
    repl: etatCarte.connectee ? session.obtenirRepl(nouveauRepl) : null,
  };
}
