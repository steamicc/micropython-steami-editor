// The actions on the board other than "Essayer": sending the project, and the
// files of the board. They go through the same sequence of the package
// (connection, program stopped, MicroPython looked for, installed if needed,
// reset): only its last step, the run of the code, is replaced by the work to
// do. So the session allows one action at a time, whatever it is.
import { messageFrancais } from '@steamicc/board-connection/carte-logique';
import { essayer, traduireMessageCarte } from '@steamicc/board-connection/deroulement';
import { ErreurDelai } from '@steamicc/board-connection/repl';
import { TEXTES } from '../textes/fr.mjs';
import {
  ID_EDITEUR,
  adapterTexte,
  avecBibliotheques,
  carteOccupee,
  fichiersPossibles,
  laisserDemarrer,
  sansAttente,
  texteSansReponse,
  vientDeDemarrer,
} from './essai.mjs';
import { listerFlash, visibles } from './sauvegarde.mjs';

export const texteErreur = (err) =>
  adapterTexte(traduireMessageCarte(messageFrancais(err, 'ecriture')), true);

// Reads the list of the files again, for the panel. `apres`: the error that
// ended the action; a board that no longer answers is not asked again.
export async function relireListe({ repl, changer }, apres) {
  if (apres instanceof ErreurDelai) return;
  try {
    const liste = await listerFlash(repl);
    changer({ flash: { liste: visibles(liste), aJour: true } });
  } catch {
    // The old list stays, marked as old.
  }
}

// type: 'envoi', 'liste', 'lecture', 'suppression' or 'capture'.
// travail({ repl, jeton, changer, dire, noter, remplace, continuer, texteAnnule }) gives
// { message } or { erreur }, shown at the end; { programme } when a program was
// followed (see redemarrerEtSuivre); { boucle } when it restarts in a loop; nothing when it was stopped. An error it
// throws is shown.
// installer: offers to install MicroPython when it is missing or too old. The
// files of an older one can be read without it, and must be, to save them.
// projet: the one that is sent; the libraries it imports are installed first.
// texteAnnule(): what to say of a send given up before any file of the project.
// Gives { fin, valeur }, valeur being the one of travail.
export async function lancerTache(
  { type, travail, projet = null, installer = false, vider = false },
  dependances,
  lancer = essayer,
) {
  const { carte, session } = dependances;
  if (type === 'envoi' && vientDeDemarrer(session.etat)) {
    const libre = await laisserDemarrer(session, dependances.delais?.programme);
    if (!libre) return { fin: 'occupe', valeur: null };
  }
  const etats = { etatCarte: carte.etat, etatSession: session.etat };
  // A click may come before the buttons are greyed.
  if (type === 'envoi' ? carteOccupee(etats) : !fichiersPossibles(etats)) {
    return { fin: 'occupe', valeur: null };
  }
  // The file was chosen on the board of before, which may not be the next one.
  if (type === 'suppression' && !carte.etat.connectee) {
    session.retenir({ message: null, erreur: TEXTES.actionPerdue });
    return { fin: 'occupe', valeur: null };
  }
  let jeton = null;
  let valeur = null;
  let sansReponse = false;
  let bibliothequesEcrites = false;
  const texteAnnule = () => (bibliothequesEcrites ? TEXTES.envoiAnnuleProjet : TEXTES.envoiAnnule);

  async function executer(repl) {
    const changer = (partie) => session.changer(jeton, partie);
    const remplace = () => session.jeton !== jeton;
    let fin;
    try {
      fin = await travail({
        repl,
        jeton,
        changer,
        dire: (message) => changer({ message }),
        noter: (partie) => changer({ tache: { ...session.etat.tache, ...partie } }),
        remplace,
        continuer: () => !remplace() && !session.arretDemande(jeton),
        texteAnnule,
      });
    } catch (err) {
      if (err?.name === 'ArretDemande') return { erreur: null, arrete: true };
      throw err; // essayer() shows it
    }
    if (fin?.boucle) {
      changer({ etape: 'fini', message: null, erreur: null });
      return { erreur: null, arrete: true };
    }
    if (fin?.programme) return { erreur: fin.programme.erreur, arrete: false };
    if (fin) {
      // Stopped or lost meanwhile: nobody waits for it any more.
      if (!remplace() && !session.arretDemande(jeton)) valeur = fin.valeur ?? null;
      changer({ etape: 'fini', message: fin.message ?? null, erreur: fin.erreur ?? null });
      // The board was reset before, and no program ran since.
      if (!remplace() && !fin.erreur) session.retenir({ programmeLance: false });
    }
    // "Stopped": the state is already the right one.
    return { erreur: null, arrete: true };
  }

  const sessionTache = Object.create(session, {
    commencer: {
      value(id) {
        jeton = session.commencer(id, { tache: { type, programme: false }, vider });
        if (projet) session.retenir({ projet: { id: projet.id, nom: projet.nom } });
        return jeton;
      },
    },
    obtenirRepl: {
      value(creer) {
        const repl = session.obtenirRepl(creer);
        const facade = {
          ...repl,
          // travail has the REPL itself: only the libraries are written by this one.
          ecrireFichier(...args) {
            bibliothequesEcrites = true;
            return repl.ecrireFichier(...args);
          },
          executer: () => executer(repl),
        };
        // "dev" is never out of date.
        if (!installer) facade.lireVersion = async () => 'dev';
        return facade;
      },
    },
  });
  const { bloc, dependances: avec } = projet
    ? avecBibliotheques(projet, dependances)
    : { bloc: {}, dependances };
  const { fin } = await lancer(
    { id: ID_EDITEUR, code: '', ...bloc },
    {
      ...sansAttente(avec),
      session: sessionTache,
      demander: installer
        ? dependances.demander
        : async () => {
            sansReponse = true;
            return 'non';
          },
    },
  );
  // Arrêter during the install of the libraries (arreterEssai lets the file on its
  // way end): the package leaves what to show to the one that stopped it.
  if (fin === 'arrete' && session.etat.etape === 'dependances') {
    session.changer(jeton, { etape: 'fini', message: texteAnnule(), erreur: null });
  }
  // Its message speaks of a run.
  if (fin === 'prise' && type === 'envoi') session.changer(jeton, { erreur: TEXTES.envoiPrise });
  if (sansReponse) session.changer(jeton, { erreur: texteSansReponse(session) });
  return { fin, valeur };
}
