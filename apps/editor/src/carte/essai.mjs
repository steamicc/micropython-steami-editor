// What the editor gives to the "try on the board" sequence of the board
// connection package (deroulement.mjs), without DOM nor WebUSB: the hook
// useCarte.js only wires these to React.
import {
  abandonnerBloc,
  arreter,
  lancerProgramme,
  signalerDeconnexion,
  travaillerSurCarte,
} from '@steamicc/board-connection/deroulement';
import { dire, texteDe } from '@steamicc/board-connection/dits';
import { BLOCS_RAM, creerRepl } from '@steamicc/board-connection/repl';
import { estPython } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { lireRadioUneFois, suivreConnexion } from './radio.mjs';
import {
  ID_EDITEUR,
  annulable,
  arretEnCours,
  attendLaCarte,
  boucleSeule,
  carteOccupee,
  enEchange,
  lisLeClavier,
  peutArreterEssai,
  vientDeDemarrer,
} from './situation.mjs';
import { DELAI_LIBERATION_MS, attendre } from './occupation.mjs';
import { oublierMessages } from './passages.mjs';
import { listerFlash, visibles } from './sauvegarde.mjs';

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

// The dependencies of travaillerSurCarte(). urls: { dapjs, firmware }. The package takes a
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

// What travaillerSurCarte() needs to install the libraries that the project imports: `bloc`,
// for its first argument, and the dependencies. The index is awaited with the pins,
// once the board is connected (the choice of the board must follow the click) and
// before anything is asked or installed; Arrêter works meanwhile. It reads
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
// observation (observation.mjs), ligne: the line of main.py to observe, on bus ('i2c' by
// default, or 'serie'); without a line, what
// was observed before is forgotten and main.py leaves as it is.
// surDepart() when the run is not refused: what was observed has just been replaced.
export async function essayerProjet(
  projet,
  dependances,
  { observation, ligne = null, bus, surDepart } = {},
) {
  const { carte, session } = dependances;
  // Clicked while the board gives its prompt back after « Arrêter ».
  if (arretEnCours(session)) {
    const finArret = () => !arretEnCours(session);
    const delai = dependances.delais?.arret ?? DELAI_LIBERATION_MS;
    if (!(await attendre(finArret, (fn) => session.abonner(fn), delai))) return { fin: 'occupe' };
  }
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
  if (ligne === null) observation?.fermer();
  const pris = ligne !== null && !observation.commencer({ ligne, projet, bus });
  surDepart?.();
  if (pris) return { fin: 'nom-pris' };
  const observe = ligne === null ? null : observation.jeton;
  const donnees = projet.fichiers.some((f) => !estPython(f.nom));
  const { bloc, dependances: avec } = avecBibliotheques(projet, dependances);
  const sources = Object.freeze(
    projet.fichiers.map(({ nom, contenu }) => Object.freeze({ nom, contenu })),
  );
  const noterLancement = () =>
    session.retenir({
      lancement: {
        projet: projet.id,
        fichiers: projet.fichiers.map((f) => f.nom),
        sources,
        enMemoire: true,
        clavier: lisLeClavier(projet.fichiers),
        carte: carte.numeroSerie,
      },
    });
  const prise = {
    id: ID_EDITEUR,
    ...bloc,
    confirmation: projet.confirmation,
    surDebut: noterLancement,
  };
  const deps = {
    ...sansAttente(avec),
    // Asked once the board is connected: it may be another one than before the click.
    epingles() {
      noterLancement();
      return avec.epingles();
    },
  };
  // reset.mjs forgets the run it follows when the board is restarted: nothing comes back.
  let suivi = false;
  const oublier =
    observe === null
      ? null
      : session.abonner(() => {
          if (session.etat.lancement) suivi = true;
          else if (suivi) observation.abandonner('redemarree', observe);
        });
  const resultat = await travaillerSurCarte(prise, deps, (outils) => {
    const { repl, jeton, stoppe, installees } = outils;
    // The board is at rest, MicroPython checked (installed if needed), and no program
    // of the student runs: its radio is read, once per connection.
    async function avant() {
      await lireRadioUneFois(dependances.suivi, repl);
      if (installees && !stoppe()) await relireApresInstallation(session, jeton, repl);
      if (!donnees || stoppe()) return null;
      const fin = await repl.executer(CODE_DOSSIER, { interne: true });
      return fin.arrete || fin.erreur ? fin : null;
    }
    // A lost end is looked for with a byte sent to the board (retrouverFin, repl.mjs): not
    // while a program that reads the keyboard runs.
    const deLEssai = {
      ...repl,
      executer: (texte, options) =>
        repl.executer(texte, { retrouverFin: !lisLeClavier(projet.fichiers), ...options }),
    };
    const pour = observe === null ? deLEssai : observation.envelopper(deLEssai);
    return lancerProgramme({ code, fichiers, avant }, deps, { ...outils, repl: pour });
  });
  oublier?.();
  // The run ended before the program: stopped, or never started.
  if (observe !== null && observe === observation.jeton && observation.etat.phase !== 'finie') {
    if (resultat?.fin === 'arrete' || resultat?.fin === 'abandonne') {
      observation.abandonner('arretee');
    } else observation.fermer();
  }
  // The files other than main.py go in a small RAM disk: too many of them is not a
  // bug to report, as the package says, but something the student can fix.
  if (resultat?.raison === 'disque-plein' && session.etat.erreur) {
    session.retenir({ erreur: TEXTES.essaiTropGros(BLOCS_RAM / 2) });
  }
  // « Annuler » in the confirmation: what the last run said is over, unless its
  // program still runs.
  if (resultat?.fin === 'annule' && !peutArreterEssai(session)) {
    oublierMessages(session);
    session.retenir({ message: TEXTES.essaiAnnule });
  }
  return resultat;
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
    oublierMessages(session);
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
  const active = attendLaCarte(etat);
  signalerDeconnexion(session);
  if (!tache || !active) return;
  if (tache.programme) session.retenir({ message: TEXTES.envoiDeconnecte, erreur: null });
  else if (tache.type === 'envoi' && tache.restants) {
    // The file being copied is neither sent nor left: the summary says so.
    const restants = tache.restants.filter((n) => n !== tache.enCours);
    const bilan = TEXTES.envoiBilan({ ...tache, restants });
    const envoiInterrompu =
      tache.projet && tache.carte && (tache.envoyes?.length || tache.enCours || restants.length)
        ? {
            projet: tache.projet,
            carte: tache.carte,
            envoyes: [...(tache.envoyes ?? [])],
            restants,
            enCours: tache.enCours ?? null,
          }
        : null;
    session.retenir({ message: null, erreur: `${TEXTES.envoiPerdu} ${bilan}`, envoiInterrompu });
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
  // The program had already ended on an error, and the last messages of an observation were awaited.
  if (arretee && !tache && session.etat.traceback) {
    const dit = dire('programme-erreur');
    session.changer(jeton, { message: texteDe(dit), messageDit: dit });
  }
  // Read after the stop: the code may have left meanwhile. Unknown: "stopped".
  if (arretee && session.etat.programmeParti === false) {
    session.changer(jeton, { message: tache ? TEXTES.actionAnnulee : TEXTES.essaiAnnule });
  }
  return arretee;
}

export { ID_EDITEUR };
