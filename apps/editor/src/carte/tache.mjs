// The actions on the board other than "Essayer": sending the project, and the
// files of the board. The package takes the board in hand as for a run (connection,
// program stopped, MicroPython looked for, installed if needed, reset), then does
// the work given (travaillerSurCarte). So the session allows one action at a time,
// whatever it is.
import { ditDe, messageFrancais } from '@steamicc/board-connection/carte-logique';
import { finirProgramme, travaillerSurCarte } from '@steamicc/board-connection/deroulement';
import { ErreurDelai } from '@steamicc/board-connection/repl';
import { TEXTES } from '../textes/fr.mjs';
import {
  ID_EDITEUR,
  avecBibliotheques,
  laisserDemarrer,
  sansAttente,
  texteSansReponse,
} from './essai.mjs';
import { carteOccupee, fichiersPossibles, vientDeDemarrer } from './situation.mjs';
import { phraseDe } from './phrases.mjs';
import { listerFlash, visibles } from './sauvegarde.mjs';

export const texteErreur = (err) =>
  phraseDe(ditDe(err, 'ecriture'), messageFrancais(err, 'ecriture'), { tache: true });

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

// What to say of a send given up before any file of the project. bibliotheques: some
// were written before.
const texteAnnule = (bibliotheques) =>
  bibliotheques ? TEXTES.envoiAnnuleProjet : TEXTES.envoiAnnule;

// type: 'envoi', 'liste', 'lecture', 'suppression' or 'capture'.
// travail({ repl, jeton, changer, dire, noter, remplace, continuer, texteAnnule }) gives
// { message } or { erreur }, shown at the end; { programme } when a program was
// followed (see redemarrerEtSuivre); { boucle } when it restarts in a loop; nothing
// when it was stopped. An error it throws is shown.
// installer: offers to install MicroPython when it is missing or too old. The
// files of an older one can be read without it, and must be, to save them.
// projet: the one that is sent; the libraries it imports are installed first.
// Gives { fin, valeur }, valeur being the one of travail.
export async function lancerTache(
  { type, travail, projet = null, installer = false, vider = false, numeroSerie = null },
  dependances,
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
  // The file or backup was chosen for the board of before, which may not be the next one.
  if (
    (type === 'suppression' || type === 'restauration') &&
    (!carte.etat.connectee || (numeroSerie !== null && carte.numeroSerie !== numeroSerie))
  ) {
    session.retenir({ message: null, erreur: TEXTES.actionPerdue });
    return { fin: 'occupe', valeur: null };
  }
  let jeton = null;
  let valeur = null;

  async function faire({ repl, changer, remplace, stoppe, installees }) {
    changer({ etape: 'programme' });
    const fin = await travail({
      repl,
      jeton,
      changer,
      dire: (message) => changer({ message }),
      noter: (partie) => changer({ tache: { ...session.etat.tache, ...partie } }),
      remplace,
      continuer: () => !stoppe(),
      texteAnnule: () => texteAnnule(installees),
    });
    if (fin?.programme) return finirProgramme({ ...fin.programme, arrete: false }, changer);
    if (fin?.boucle) changer({ etape: 'fini', message: null, erreur: null });
    else if (fin) {
      // Stopped or lost meanwhile: nobody waits for it any more.
      if (!stoppe()) valeur = fin.valeur ?? null;
      changer({ etape: 'fini', message: fin.message ?? null, erreur: fin.erreur ?? null });
      // The board was reset before, and no program ran since.
      if (!remplace() && !fin.erreur) session.retenir({ programmeLance: false });
    }
    // "Stopped": the state is already the right one.
    return { fin: 'arrete' };
  }

  const { bloc, dependances: avec } = projet
    ? avecBibliotheques(projet, dependances)
    : { bloc: {}, dependances };
  const { fin } = await travaillerSurCarte(
    {
      id: ID_EDITEUR,
      ...bloc,
      installer,
      debut: { tache: { type, programme: false }, vider },
      surDebut(j) {
        jeton = j;
      },
    },
    sansAttente(avec),
    faire,
  );
  // Arrêter during the install of the libraries (arreterEssai lets the file on its
  // way end): the package leaves what to show to the one that stopped it.
  if (fin === 'arrete' && session.etat.etape === 'dependances') {
    const message = texteAnnule(!session.etat.telechargement);
    session.changer(jeton, { etape: 'fini', message, erreur: null });
  }
  // Its message speaks of a run.
  if (fin === 'prise' && type === 'envoi') session.changer(jeton, { erreur: TEXTES.envoiPrise });
  if (fin === 'muette') session.changer(jeton, { erreur: texteSansReponse(session) });
  return { fin, valeur };
}
