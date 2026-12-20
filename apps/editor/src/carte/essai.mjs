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
import { BLOCS_RAM, creerRepl } from '@steamicc/board-connection/repl';
import { peutDeconnecter } from '@steamicc/board-connection/carte-logique';
import { estPython } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { lireRadioUneFois, suivreConnexion } from './radio.mjs';
import { listerFlash, visibles } from './sauvegarde.mjs';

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

// The dependencies of essayer(). urls: { dapjs, firmware }. The package takes a
// board that could not be taken out of its loop for one without MicroPython: the
// question says what it is (raison: 'boucle'). suivi: what the connection learnt
// of the board (radio.mjs), told of a connection made by Essayer; its radio is
// read by the first Essayer or Envoyer. bibliotheques: those of the page
// (creerBibliotheques), installed when a program imports them. pileOccupee(): the
// radio update or « Préparer les cartes » holds the board.
export function dependancesEssai({
  carte,
  session,
  creerRepl,
  version,
  urls,
  suivi,
  bibliotheques,
  pileOccupee,
}) {
  return {
    bibliotheques,
    pileOccupee,
    // The package resets a board that does not answer; in a loop, main.py may be
    // writing a file at that time: only boucle.mjs knows when to do it.
    carte: Object.create(carte, {
      redemarrer: {
        value: async () => {
          if (!session.etat.boucle) await carte.redemarrer();
        },
      },
      connecter: {
        value: async (...args) => {
          await carte.connecter(...args);
          // Not waited for: the DAPLink is read beside the run.
          if (suivi) suivreConnexion(suivi, carte);
        },
      },
    }),
    creerRepl,
    session,
    suivi,
    demander: (type, donnees) =>
      session.demander(
        type,
        type === 'installation' && session.etat.boucle
          ? { ...donnees, raison: 'boucle', autreCause: false }
          : donnees,
      ),
    epingles: epinglesEditeur(version),
    urls: { dapjs: urls.dapjs, firmware: urls.firmware },
  };
}

// What essayer() needs to install the libraries that the project imports: `bloc`,
// for its first argument, and the dependencies. The index is awaited with the pins,
// once the board is connected (the choice of the board must follow the click) and
// before anything is asked or installed; Arrêter works meanwhile. essayer() reads
// the list after that, when it is filled.
export function avecBibliotheques(projet, dependances) {
  const besoin = dependances.bibliotheques?.pour(projet) ?? null;
  if (!besoin) return { bloc: {}, dependances };
  return {
    bloc: { dependances: besoin.liste },
    dependances: {
      ...dependances,
      async epingles() {
        await besoin.preparer();
        return dependances.epingles();
      },
    },
  };
}

// A board that has just restarted (Envoyer, Ctrl-D) misses the Ctrl-C: how long
// to wait before its program is stopped, by Arrêter or by the next action.
export const DELAI_DEMARRAGE_MS = 1000;

// false: another action started, or the board left, meanwhile (a double click).
export async function laisserDemarrer(session, delai = DELAI_DEMARRAGE_MS) {
  const { jeton } = session;
  const reste = session.etat.tache.depuis + delai - Date.now();
  if (reste <= 0) return true;
  session.changer(jeton, { message: TEXTES.arretEnCours });
  await new Promise((resoudre) => setTimeout(resoudre, reste));
  return session.jeton === jeton;
}

// Waited for only then: a first connection must follow the click at once.
export const vientDeDemarrer = ({ etape, tache }) =>
  etape === 'programme' && Boolean(tache?.depuis) && tache.programme;

// The last attempt to take the board back failed (boucle.mjs): if this one does
// too, the install is offered at once, without looking for MicroPython any longer.
export const sansAttente = (dependances) => {
  const { boucle, repriseRatee } = dependances.session.etat;
  if (!boucle || !repriseRatee) return dependances;
  return { ...dependances, delais: { ...dependances.delais, demarrage: 0 } };
};

// Nothing to say but "no answer"; "press Reset" would be of no use in a loop.
export const texteSansReponse = ({ etat }) =>
  etat.boucle ? TEXTES.repriseEchec : TEXTES.carteSansReponse;

// open('mesures.csv') must find the file of the project, which is in the RAM disk
// for a run: the program then starts there. Run apart from the program, whose
// lines keep their numbers, and leaves it no name. Every reset of MicroPython
// goes back to /flash.
const CODE_DOSSIER = "__import__('os').chdir('/ram')";

// The session for a run: only the launch of the program changes.
function sessionEnRam(session) {
  return Object.create(session, {
    obtenirRepl: {
      value(creer) {
        const repl = session.obtenirRepl(creer);
        return {
          ...repl,
          async executer(code, options) {
            const { jeton } = session;
            const fin = await repl.executer(CODE_DOSSIER, { interne: true });
            // Stopped just after it: the program would start after the stop.
            if (session.jeton !== jeton || session.arretDemande(jeton)) {
              return { erreur: null, arrete: true };
            }
            return fin.arrete || fin.erreur ? fin : repl.executer(code, options);
          },
        };
      },
    },
  });
}

// An install adds /flash/lib: the list of the files, if it is shown, is read again.
// It stays marked as old, for the program that starts may change the files.
async function relireApresInstallation(session, jeton, repl) {
  if (!session.etat.flash) return;
  try {
    const liste = visibles(await listerFlash(repl));
    session.changer(jeton, { flash: { liste, aJour: false } });
  } catch {
    // The old list stays, marked as old.
  }
}

// The session, whose REPL does two things just before the program: it reads the
// radio of the board, once per connection (lireRadioUneFois), and the list of the
// files after an install of libraries. The sequence holds then the raw REPL of a
// board at rest, MicroPython checked (installed if needed), and no program of the
// student runs. Stopped meanwhile: the program does not start.
function sessionPreparee(session, base, suivi) {
  return Object.create(base, {
    obtenirRepl: {
      value(creer) {
        const repl = base.obtenirRepl(creer);
        // The REPL of the session itself: nothing of the run (folder) before.
        const brut = session.obtenirRepl(creer);
        let installees = false;
        return {
          ...repl,
          // A run writes nothing else in /flash than its libraries.
          ecrireFichier(...args) {
            installees = true;
            return repl.ecrireFichier(...args);
          },
          async executer(code, options) {
            if (options?.interne) return repl.executer(code, options);
            const { jeton } = session;
            await lireRadioUneFois(suivi, brut);
            if (installees && session.jeton === jeton && !session.arretDemande(jeton)) {
              await relireApresInstallation(session, jeton, brut);
            }
            if (session.jeton !== jeton || session.arretDemande(jeton)) {
              return { erreur: null, arrete: true };
            }
            return repl.executer(code, options);
          },
        };
      },
    },
  });
}

// The RAM disk of a run: the files other than main.py cannot be bigger, even
// before the room its file system takes.
const OCTETS_RAM = (BLOCS_RAM / 2) * 1024;
const encodeur = new TextEncoder();
const taille = (fichiers) =>
  fichiers.reduce((n, { contenu }) => n + encodeur.encode(contenu).length, 0);

// Runs the project shown. Possible in read-only or conflict too: a run does
// not change the project. The project run is kept in the session, as `projet`
// ({ id, nom }): another one may be on screen when an error arrives. `lancement`
// tells what its errors are about (erreurExpliquee), and on which board (its serial
// number, see oublierAutreCarte in saisie.mjs). projet.confirmation: what an example
// changes on the board for good, asked before anything is sent.
export async function essayerProjet(projet, dependances, lancer = essayer) {
  const { carte, session } = dependances;
  if (vientDeDemarrer(session.etat)) {
    const libre = await laisserDemarrer(session, dependances.delais?.programme);
    if (!libre) return { fin: 'occupe' };
  }
  if (carteOccupee({ etatCarte: carte.etat, etatSession: session.etat })) return { fin: 'occupe' };
  // Said before anything leaves: a run would first empty the console.
  const { code, fichiers } = partiesDuProjet(projet);
  if (!code.trim()) {
    session.retenir({ message: TEXTES.mainVide, erreur: null });
    return { fin: 'vide' };
  }
  if (taille(fichiers) > OCTETS_RAM) {
    session.retenir({ message: null, erreur: TEXTES.essaiTropGros(OCTETS_RAM / 1024) });
    return { fin: 'trop-gros' };
  }
  const donnees = projet.fichiers.some((f) => !estPython(f.nom));
  const { confirmation } = projet;
  const { bloc, dependances: avec } = avecBibliotheques(projet, dependances);
  const deps = sansAttente(avec);
  const noterLancement = () =>
    session.retenir({
      lancement: {
        projet: projet.id,
        fichiers: projet.fichiers.map((f) => f.nom),
        enMemoire: true,
        carte: carte.numeroSerie,
      },
    });
  const base = sessionPreparee(
    session,
    donnees ? sessionEnRam(session) : session,
    dependances.suivi,
  );
  const sessionEssai = Object.create(base, {
    // Only then is it this run: before, it may be refused (another one is being
    // prepared) or wait for its confirmation.
    commencer: {
      value(id) {
        const jeton = base.commencer(id);
        session.retenir({ projet: { id: projet.id, nom: projet.nom } });
        noterLancement();
        return jeton;
      },
    },
    obtenirRepl: {
      value(creer) {
        // Connected: it may be another board than before the click.
        noterLancement();
        return base.obtenirRepl(creer);
      },
    },
  });
  return lancer(
    { id: ID_EDITEUR, ...partiesDuProjet(projet), ...bloc, ...(confirmation && { confirmation }) },
    { ...deps, session: sessionEssai },
  );
}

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
    ['ouverture', 'ecriture'].includes(etatSession.saisie)
  );
}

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
function annulable(session) {
  const { etape } = session.etat;
  if (!estOccupee(session.etat) || ['installation', 'question'].includes(etape)) return false;
  return !(etape === 'arret' && session.arretDemande(session.jeton));
}

// The program restarts in a loop, and no action is under way.
const boucleSeule = ({ etat }) =>
  Boolean(etat.boucle) &&
  !estOccupee(etat) &&
  !peutArreter(etat) &&
  !['ouverture', 'ecriture'].includes(etat.saisie);

export function peutArreterEssai(session) {
  const { tache, reprise } = session.etat;
  if (reprise) return reprise.etat !== 'annulee';
  if (boucleSeule(session)) return true;
  if (enEchange(session.etat)) {
    // A deletion is over at once. A send already stopped ends its file.
    if (tache?.type === 'suppression') return false;
    if (tache?.type === 'envoi') return !session.arretDemande(session.jeton);
  }
  return peutArreter(session.etat) || annulable(session);
}

// Files put back by the repair (sauvegarde.mjs), told until the next action.
export const noterRemis = (session, noms) => {
  if (noms.length) session.retenir({ remis: [...(session.etat.remis ?? []), ...noms] });
};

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
    signalerRemis: (noms) => noterRemis(session, noms),
    // interne: code of the editor, not the program of the student.
    async executer(code, { interne = false, ...options } = {}) {
      lancement = !interne;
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
    session.retenir({ message: null, erreur: null, remis: null });
  }
  await fin;
}

// The board left (unplugged, released) during an action. What was sent is told;
// a project already sent needs no board link any more.
export function signalerPerte(session) {
  const { etat } = session;
  const { tache } = etat;
  if (etat.etape === 'dependances') {
    signalerDeconnexion(session);
    // No program was followed yet, whatever the package says.
    session.retenir({ message: null, erreur: TEXTES.actionPerdue });
    return;
  }
  // The index of the libraries may be awaited, up to its limit (avecBibliotheques):
  // nothing else would end the run before.
  if (etat.etape === 'verification') {
    signalerDeconnexion(session);
    session.terminer({ etape: 'fini', message: null, erreur: TEXTES.actionPerdue });
    return;
  }
  const active = peutArreter(etat) || ['arret', 'question'].includes(etat.etape);
  signalerDeconnexion(session);
  if (!tache || !active) return;
  if (tache.programme) session.retenir({ message: TEXTES.envoiDeconnecte, erreur: null });
  else if (tache.type === 'envoi' && tache.restants) {
    // The file being copied is neither sent nor left: the summary says so.
    const restants = tache.restants.filter((n) => n !== tache.enCours);
    const bilan = TEXTES.envoiBilan({ ...tache, restants });
    session.retenir({ message: null, erreur: `${TEXTES.envoiPerdu} ${bilan}` });
  } else session.retenir({ message: null, erreur: TEXTES.actionPerdue });
}

// Nothing is followed any more, but the package only stops a program it started.
function arreterBoucle(session) {
  const jeton = session.commencer(ID_EDITEUR, { vider: false });
  session.retenir({ programmeParti: true });
  session.changer(jeton, { etape: 'programme' });
  return arreter({ session });
}

// Arrêter: stops the program, or cancels a run being prepared, which then
// sends nothing more to the board. Stopped while its files or its code were
// on their way, the program never ran: the run is cancelled too.
// A project being sent is stopped between two files, without Ctrl-C: it could
// fall between the two renames that put a file in place.
export async function arreterEssai(session, { delai } = {}) {
  const { jeton } = session;
  const { tache } = session.etat;
  if (!peutArreterEssai(session)) return null;
  // The board is being taken back: no more Ctrl-C.
  const { reprise } = session.etat;
  if (reprise) session.retenir({ reprise: { ...reprise, etat: 'annulee' } });
  if (annulable(session)) {
    abandonnerBloc(session, ID_EDITEUR);
    if (tache) {
      const message = tache.type === 'envoi' ? TEXTES.envoiAnnule : TEXTES.actionAnnulee;
      session.retenir({ message });
    }
    return true;
  }
  if (reprise) return true;
  if (boucleSeule(session)) return arreterBoucle(session);
  if (enEchange(session.etat) && tache?.type === 'envoi') {
    session.demanderArret();
    session.changer(jeton, { message: TEXTES.envoiArretDemande });
    return true;
  }
  if (vientDeDemarrer(session.etat) && !(await laisserDemarrer(session, delai))) return null;
  if (boucleSeule(session)) return arreterBoucle(session);
  const arretee = await arreter({ session });
  // Read after the stop: the code may have left meanwhile. Unknown: "stopped".
  if (arretee && session.etat.programmeParti === false) {
    session.changer(jeton, { message: tache ? TEXTES.actionAnnulee : TEXTES.essaiAnnule });
  }
  return arretee;
}

// Which board buttons can be used. webusb: the browser can reach the board.
// arretPossible: peutArreterEssai(session).
export function etatBoutons({ webusb, etatCarte, etatSession, arretPossible }) {
  const etats = { etatCarte, etatSession };
  const occupee = carteOccupee(etats);
  return {
    essayer: webusb && !occupee,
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

// The files other than main.py go in a small RAM disk: too many of them is not a
// bug to report, as the package says, but something the student can fix.
const DISQUE_PLEIN = /^(.*) : le disque en RAM de la carte est plein \((\d+) ko\)\..*$/s;

// The texts of the package are written for the wiki, whose button is called
// "Essayer sur la carte" under an example: the same texts, with the words of
// the editor, and its apostrophes (between two letters only: a quoted name keeps
// its quotes). For every text of the package that is shown, never for what the
// board prints. tache: another action than Essayer, which is not the button to
// use again. choisirCarte: « Essayer » is for the simulator, as it is once the board is
// lost (cible.mjs): « Carte » must be chosen again.
export function adapterTexte(texte, tache, { choisirCarte = false } = {}) {
  if (typeof texte !== 'string') return texte;
  const adapte = (
    tache
      ? texte.replace(/cliquer (?:de nouveau )?sur « Essayer sur la carte »/, 'réessayer')
      : texte
  )
    .replaceAll('« Essayer sur la carte »', '« Essayer »')
    .replaceAll('cet exemple', 'ce programme')
    .replace(DISQUE_PLEIN, (_, debut, taille) => `${debut} : ${TEXTES.projetTropGrosEssai(taille)}`)
    .replace(/(?<=\p{L})'(?=\p{L})/gu, '’');
  if (!choisirCarte) return adapte;
  return adapte
    .replace(
      'si besoin, puis cliquer de nouveau',
      'si besoin, puis choisir « Carte » et cliquer de nouveau',
    )
    .replace(
      '« Essayer » pour le relancer.',
      '« Essayer » pour le relancer, après avoir choisi « Carte ».',
    );
}
