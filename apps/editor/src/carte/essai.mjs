// What the editor gives to the "try on the board" sequence of the board
// connection package (deroulement.mjs), without DOM nor WebUSB: the hook
// useCarte.js only wires these to React.
import {
  abandonnerBloc,
  arreter,
  essayer,
  estOccupee,
  peutArreter,
  signalerDeconnexion,
  statutPastille,
} from '@steamicc/board-connection/deroulement';
import { creerRepl } from '@steamicc/board-connection/repl';
import { peutDeconnecter } from '@steamicc/board-connection/carte-logique';
import { TEXTES } from '../textes/fr.mjs';

// The editor has a single "block": the project shown. A constant id keeps the
// console, the questions and the status on the board whatever the project
// opened meanwhile (the session of the package follows one id at a time).
export const ID_EDITEUR = 'editeur';

const PRINCIPAL = 'main.py';

// main.py goes as the code, the other files as the files of the run (written
// in the RAM disk of the board before the code runs).
export function partiesDuProjet(projet) {
  const principal = projet.fichiers.find((f) => f.nom === PRINCIPAL);
  return {
    code: principal?.contenu ?? '',
    fichiers: projet.fichiers
      .filter((f) => f.nom !== PRINCIPAL)
      .map(({ nom, contenu }) => ({ nom, contenu })),
  };
}

// The pinned versions, as chargerEpingles would give them: the firmware of
// epinglage/firmware.json; no DAPLink pin in the editor (no update offered).
export function epinglesEditeur(version) {
  const epingles = Object.freeze({ micropython: Object.freeze({ version }), daplink: null });
  return () => Promise.resolve(epingles);
}

// The dependencies of essayer(). urls: { dapjs, firmware }.
export function dependancesEssai({ carte, session, creerRepl, version, urls }) {
  return {
    carte,
    creerRepl,
    session,
    demander: session.demander,
    epingles: epinglesEditeur(version),
    urls: { dapjs: urls.dapjs, firmware: urls.firmware },
  };
}

// Runs the project shown. Possible in read-only or conflict too: a run does
// not change the project. The project run is kept in the session, as `projet`
// ({ id, nom }): another one may be on screen when an error arrives.
export function essayerProjet(projet, dependances, lancer = essayer) {
  const { session } = dependances;
  const avant = session.jeton;
  const essai = lancer({ id: ID_EDITEUR, ...partiesDuProjet(projet) }, dependances);
  // Unchanged: refused, another run is being prepared.
  if (session.jeton !== avant) session.retenir({ projet: { id: projet.id, nom: projet.nom } });
  return essai;
}

// Can the run be cancelled before its program starts? Not during the install
// (a cut flash leaves the board without firmware), nor while a stop already
// asked for is under way. A question has its own Annuler.
function annulable(session) {
  const { etape } = session.etat;
  if (!estOccupee(session.etat) || ['installation', 'question'].includes(etape)) return false;
  return !(etape === 'arret' && session.arretDemande(session.jeton));
}

export function peutArreterEssai(session) {
  return peutArreter(session.etat) || annulable(session);
}

const CTRL_D = 4;

// The REPL of the package, which also notes in the session (programmeParti)
// that the program left. The package says "programme" as soon as it hands the
// code to the REPL, which still has to enter raw mode and send it: the program
// only starts with the Ctrl-D that ends the code, a packet of its own.
export function replSuivi({ ecrire, ecouter }, session) {
  let lancement = false;
  const repl = creerRepl({
    ecrire: (octets) => {
      if (lancement && octets.length === 1 && octets[0] === CTRL_D) {
        lancement = false;
        session.retenir({ programmeParti: true });
      }
      return ecrire(octets);
    },
    ecouter,
  });
  return {
    ...repl,
    async executer(code, options) {
      lancement = true;
      try {
        return await repl.executer(code, options);
      } finally {
        lancement = false;
      }
    },
  };
}

// Déconnecter, asked by the student: the status of the last run goes too. A
// board unplugged keeps its message (useCarte). Refused while the board is
// reserved: nothing changes.
export async function deconnecterCarte({ carte, session }) {
  const fin = carte.deconnecter();
  // The state of the board changes at once; only its release takes time.
  if (!carte.etat.connectee) {
    signalerDeconnexion(session);
    session.retenir({ message: null, erreur: null });
  }
  await fin;
}

// Arrêter: stops the program, or cancels a run being prepared, which then
// sends nothing more to the board. Stopped while its files or its code were
// on their way, the program never ran: the run is cancelled too.
export async function arreterEssai(session) {
  if (annulable(session)) {
    abandonnerBloc(session, ID_EDITEUR);
    return true;
  }
  const { jeton } = session;
  const arretee = await arreter({ session });
  // Read after the stop: the code may have left meanwhile. Unknown: "stopped".
  if (arretee && session.etat.programmeParti === false) {
    session.changer(jeton, { message: TEXTES.essaiAnnule });
  }
  return arretee;
}

// Which board buttons can be used. webusb: the browser can reach the board.
// arretPossible: peutArreterEssai(session).
export function etatBoutons({ webusb, etatCarte, etatSession, arretPossible }) {
  const occupee = estOccupee(etatSession) || etatCarte.occupee;
  return {
    essayer: webusb && !occupee,
    arreter: webusb && arretPossible,
    connecter: webusb && !etatCarte.connectee && !occupee,
    deconnecter: webusb && peutDeconnecter(etatCarte) && !estOccupee(etatSession),
  };
}

// Status of the header pill: the board as a whole, not one block.
export function statutBandeau(etatCarte, etatSession) {
  return statutPastille(etatCarte, etatSession, etatSession.actif ?? ID_EDITEUR);
}

// The files other than main.py go in a small RAM disk: too many of them is not a
// bug to report, as the package says, but something the student can fix.
const DISQUE_PLEIN = /^(.*) : le disque en RAM de la carte est plein \((\d+) ko\)\..*$/s;

// The texts of the package are written for the wiki, whose button is called
// "Essayer sur la carte" under an example: the same texts, with the words of
// the editor, and its apostrophes (between two letters only: a quoted name keeps
// its quotes). For every text of the package that is shown, never for what the
// board prints.
export function adapterTexte(texte) {
  if (typeof texte !== 'string') return texte;
  return texte
    .replaceAll('« Essayer sur la carte »', '« Essayer »')
    .replaceAll('cet exemple', 'ce programme')
    .replace(DISQUE_PLEIN, (_, debut, taille) => `${debut} : ${TEXTES.projetTropGrosEssai(taille)}`)
    .replace(/(?<=\p{L})'(?=\p{L})/gu, '’');
}
