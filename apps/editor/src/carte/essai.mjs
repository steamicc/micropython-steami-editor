// What the editor gives to the "try on the board" sequence of the board
// connection package (deroulement.mjs), without DOM nor WebUSB: the hook
// useCarte.js only wires these to React.
import {
  abandonnerBloc,
  arreter,
  essayer,
  estOccupee,
  peutArreter,
  statutPastille,
} from '@steamicc/board-connection/deroulement';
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

// Arrêter: stops the program, or cancels a run being prepared, which then
// sends nothing more to the board.
export async function arreterEssai(session) {
  if (annulable(session)) {
    abandonnerBloc(session, ID_EDITEUR);
    return true;
  }
  return arreter({ session });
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
// the editor.
export function adapterTexte(texte) {
  if (typeof texte !== 'string') return texte;
  return texte
    .replaceAll('« Essayer sur la carte »', '« Essayer »')
    .replaceAll('cet exemple', 'ce programme')
    .replace(
      DISQUE_PLEIN,
      (_, debut, taille) => `${debut} : ${TEXTES.projetTropGrosEssai(taille)}`,
    );
}
