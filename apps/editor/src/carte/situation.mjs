// What the board is doing, and what the editor may do with it now, read from
// the state of the board (carte.mjs) and of the session (deroulement.mjs, with
// the fields of the editor, journal.mjs). The readers ask here, and never combine
// the fields themselves.
import { estOccupee, peutArreter, statutPastille } from '@steamicc/board-connection/deroulement';
import { peutDeconnecter } from '@steamicc/board-connection/carte-logique';
import { TEXTES } from '../textes/fr.mjs';

// The editor has a single "block": the project shown. A constant id keeps the
// console, the questions and the status on the board whatever the project
// opened meanwhile (the session of the package follows one id at a time).
export const ID_EDITEUR = 'editeur';

// A line typed in the console opens the REPL, or is on its way to the board.
export const ligneEnRoute = ({ saisie }) => saisie === 'ouverture' || saisie === 'ecriture';

// An action waits for the board: lost meanwhile, it ends with a message.
export const attendLaCarte = (etat) =>
  peutArreter(etat) || etat.etape === 'arret' || etat.etape === 'question';

// The program of Essayer runs, in the raw REPL (which never runs main.py).
export const essaiTourne = ({ etape, tache }) => etape === 'programme' && !tache;

// The program of the editor that runs on the board names the keyboard (input(), sys.stdin):
// a line can be sent to it. Not before it has left: the bytes would go into its code.
export const lisLeClavier = (fichiers) =>
  fichiers.some(({ nom, contenu }) => /\.py$/.test(nom) && /\binput\s*\(|\bstdin\b/.test(contenu));
export const entreePossible = ({ etatCarte, etatSession }) =>
  etatCarte.connectee &&
  programmeTourne(etatSession) &&
  Boolean(etatSession.programmeParti && etatSession.lancement?.clavier) &&
  !etatSession.boucle &&
  !etatSession.reprise;

// Waited for only then: a first connection must follow the click at once.
export const vientDeDemarrer = ({ etape, tache }) =>
  etape === 'programme' && Boolean(tache?.depuis) && tache.programme;

// « Continuer sans mettre à jour » was chosen for the older MicroPython of the board
// connected: the student is told, as long as it applies (the package forgets it
// when the board leaves).
export const avertissementFirmware = ({ etatCarte, etatSession }) =>
  etatCarte.connectee && etatSession.installationReportee ? TEXTES.firmwareAncien : null;

// Files go to or from the board: nothing else may start, and no program runs. The
// package only knows the stage "programme" for the actions of the editor; it has one
// for the libraries installed before a run or a send.
export const enEchange = ({ etape, tache }) =>
  etape === 'dependances' || (etape === 'programme' && Boolean(tache) && !tache.programme);

// A program runs on the board, and its output is followed.
export const programmeTourne = (etatSession) => peutArreter(etatSession) && !enEchange(etatSession);

// The board is taken: no other action may start, even one that would first
// stop the program.
export function carteOccupee({ etatCarte, etatSession }) {
  return (
    estOccupee(etatSession) ||
    etatCarte.occupee ||
    enEchange(etatSession) ||
    // The confirmation of an example is asked before its run starts.
    etatSession.encart?.type === 'confirmation' ||
    ligneEnRoute(etatSession)
  );
}

// « Arrêter » was clicked and the board is giving its prompt back: Essayer may be
// clicked meanwhile, and waits for the end of the stop (essayerProjet). Not the
// reset before a launch, which also has the stage 'arret'.
export const arretEnCours = (session) =>
  session.etat.etape === 'arret' && session.arretDemande(session.jeton);

// The files of the board: never at the cost of a program, or of a line typed
// in the console, that runs.
export const fichiersPossibles = (etats) =>
  !carteOccupee(etats) &&
  !programmeTourne(etats.etatSession) &&
  etats.etatSession.saisie !== 'commande';

// The line typed in the console: a line that runs may ask for another one.
export const saisiePossible = (etats) =>
  etats.etatCarte.connectee && !carteOccupee(etats) && !programmeTourne(etats.etatSession);

// Can the run be cancelled before its program starts? Not during the install
// (a cut flash leaves the board without firmware), nor while a stop already
// asked for is under way. A question has its own Annuler.
export function annulable(session) {
  const { etape } = session.etat;
  if (!estOccupee(session.etat) || ['installation', 'question'].includes(etape)) return false;
  return !(etape === 'arret' && session.arretDemande(session.jeton));
}

// The program restarts in a loop, and no action is under way.
export const boucleSeule = ({ etat }) =>
  Boolean(etat.boucle) && !estOccupee(etat) && !peutArreter(etat) && !ligneEnRoute(etat);

export function peutArreterEssai(session) {
  const { tache, reprise } = session.etat;
  if (reprise) return reprise.etat !== 'annulee';
  if (boucleSeule(session)) return true;
  if (enEchange(session.etat)) {
    // A deletion is over at once. A send or restore already stopped ends its file.
    if (tache?.type === 'suppression') return false;
    if (tache?.type === 'envoi' || tache?.type === 'restauration') {
      return !session.arretDemande(session.jeton);
    }
  }
  return peutArreter(session.etat) || annulable(session);
}

// The stage 'programme' of a run followed: its libraries and its files are
// written (the package may still talk to the REPL before the code leaves).
// Before, what goes to the board is not a program yet (reset.mjs).
export const programmeEnMarche = (etat) => etat.etape === 'programme' && programmeTourne(etat);

// The board is taken by the editor itself: a run being prepared, a question,
// files on their way, a line typed. A program that runs is not counted: it can
// be stopped. For « Préparer les cartes » (occupation.mjs).
export const sessionOccupee = (etatSession) =>
  carteOccupee({ etatCarte: { occupee: false }, etatSession });

// Closing or reloading the page would cut what is under way: an install (the
// board would have no firmware left), a send or a restore (a part only).
export const aFinirAvantDeFermer = (etatSession) =>
  etatSession.etape === 'installation' ||
  (enEchange(etatSession) &&
    (etatSession.tache?.type === 'envoi' || etatSession.tache?.type === 'restauration'));

// Which board buttons can be used. webusb: the browser can reach the board.
// arretPossible: peutArreterEssai(session).
export function etatBoutons({ webusb, etatCarte, etatSession, arretPossible, arretEnCours }) {
  const etats = { etatCarte, etatSession };
  const occupee = carteOccupee(etats);
  // Free once the stop is over.
  const apresArret =
    Boolean(arretEnCours) &&
    !carteOccupee({ etatCarte, etatSession: { ...etatSession, etape: 'fini' } });
  return {
    essayer: webusb && (!occupee || apresArret),
    envoyer: webusb && !occupee,
    arreter: webusb && Boolean(arretPossible),
    connecter: webusb && !etatCarte.connectee && !occupee,
    deconnecter: webusb && peutDeconnecter(etatCarte) && !occupee,
    fichiers: webusb && fichiersPossibles(etats),
    saisie: webusb && saisiePossible(etats),
  };
}

// Status of the header pill: the board as a whole, not one block.
export function statutBandeau(etatCarte, etatSession) {
  if (etatCarte.connectee && enEchange(etatSession)) return 'echange';
  return statutPastille(etatCarte, etatSession, etatSession.actif ?? ID_EDITEUR);
}

// The field of the console: 'carte' (none connected), 'programme' (its input
// goes nowhere), 'entree' (it goes to the program), 'bloc' (a block is being typed), 'possible' or
// 'occupee'. A line on its way, or the prompt looked for, does not close the
// field: the next line can be typed.
export function etatSaisie({ etatCarte, etatSession }, boutons) {
  if (!etatCarte.connectee) return 'carte';
  if (entreePossible({ etatCarte, etatSession })) return 'entree';
  if (programmeTourne(etatSession)) return 'programme';
  if (!boutons.saisie && !ligneEnRoute(etatSession)) return 'occupee';
  return etatSession.saisie === 'bloc' ? 'bloc' : 'possible';
}

// What the messages under the code show (MessagesCarte.jsx).
export const messagesCarte = ({ etatCarte, etatSession }) => ({
  // The program runs: the header and the console say it already, the message
  // is for screen readers only.
  dejaDit: etatSession.etape === 'programme' && !etatSession.message && !etatSession.reprise,
  // The program restarts in a loop, and nothing else is told.
  boucle:
    Boolean(etatSession.boucle) &&
    !etatSession.erreur &&
    !etatSession.reprise &&
    ['repos', 'fini'].includes(etatSession.etape),
  installation: etatSession.etape === 'installation' && etatCarte.occupee,
});
