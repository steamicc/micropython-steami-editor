// What is typed in the console goes to the normal REPL of the board. The REPL
// of the package brings it to its prompt (Ctrl-C, Ctrl-B); from then on, every
// byte of the board is shown, until another action starts.
//
// session.etat.saisie: null; 'ouverture' (prompt being looked for) and
// 'ecriture' (line on its way), during which nothing else can start;
// 'commande' (the board runs the line); 'prete' (at its prompt).
import { texteErreur } from './tache.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { ID_EDITEUR, saisiePossible } from './essai.mjs';
import { redemarrerEtSuivre } from './suivi.mjs';

const INVITE = '>>> ';
// The normal REPL has no flow control, and echoes each character.
const PAQUET = 32;
const PAUSE_MS = 10;
// After the first prompt, the banner may still be on its way.
const CALME_MS = 100;
// A board that has just restarted misses the first Ctrl-C.
const ESSAIS = 4;

// ">>> ", or "... " with the indentation that MicroPython adds.
const A_L_INVITE = /(?:>>> |(?:^|\n)\.\.\. *)$/;
// eslint-disable-next-line no-control-regex
const ECHAPPEMENTS = /\x1b\[[0-9;]*[A-Za-z]/g;

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

export function creerSaisie({ carte, session, journal, creerRepl, attendre = dormir }) {
  let ecoute = null; // { jeton, repl, desabonner, enCommande }

  const ouverte = () =>
    ecoute !== null && session.jeton === ecoute.jeton && session.repl === ecoute.repl;

  function fermer() {
    ecoute?.desabonner();
    ecoute = null;
  }
  // Another action started, or the board left.
  session.abonner(() => {
    if (ecoute && !ouverte()) fermer();
  });

  const possible = () => saisiePossible({ etatCarte: carte.etat, etatSession: session.etat });

  // The trace is shown after the output: what comes next would be above it.
  function rangerTrace() {
    const { traceback } = session.etat;
    if (!traceback) return;
    ajouterALaLigne(traceback);
    session.retenir({ traceback: null });
  }

  function ajouterALaLigne(texte) {
    journal.ajouter(journal.finDeLigne ? texte : `\n${texte}`);
  }

  async function trouverInvite(repl, valide) {
    for (let i = 0; i < ESSAIS && valide(); i++) {
      if (await repl.interrompre()) return valide();
    }
    return false;
  }

  function ecouter(jeton, repl) {
    const decodeur = new TextDecoder();
    let queue = '';
    const celle = { jeton, repl, enCommande: false };
    celle.desabonner = carte.ecouterSerie((octets) => {
      const texte = decodeur.decode(octets, { stream: true }).replace(ECHAPPEMENTS, '');
      journal.ajouter(texte);
      queue = (queue + texte).slice(-200);
      if (!A_L_INVITE.test(queue)) return;
      celle.enCommande = false;
      if (session.etat.saisie === 'commande') session.retenir({ saisie: 'prete' });
    });
    celle.oublier = () => {
      queue = '';
    };
    return celle;
  }

  // Brings the board to its prompt. What the last program left (variables,
  // imports) is still there: no reset.
  async function ouvrir() {
    fermer();
    const repl = session.obtenirRepl(creerRepl);
    const { jeton } = session;
    const valide = () => session.jeton === jeton && session.repl === repl;
    session.retenir({ saisie: 'ouverture', message: null, erreur: null, programmeLance: true });
    try {
      const trouvee = await trouverInvite(repl, valide);
      if (trouvee) await attendre(CALME_MS);
      if (!valide()) return false;
      if (!trouvee) {
        session.retenir({ saisie: null, erreur: TEXTES.carteSansReponse });
        return false;
      }
    } catch (err) {
      if (valide()) session.retenir({ saisie: null, erreur: texteErreur(err) });
      return false;
    }
    rangerTrace();
    ajouterALaLigne(INVITE);
    ecoute = ecouter(jeton, repl);
    session.retenir({ saisie: 'prete' });
    return true;
  }

  async function ecrire(octets) {
    const celle = ecoute;
    celle.enCommande = true;
    celle.oublier();
    const { flash } = session.etat;
    session.retenir({
      saisie: 'ecriture',
      message: null,
      erreur: null,
      // The line may change the files.
      flash: flash && { ...flash, aJour: false },
    });
    try {
      for (let i = 0; i < octets.length; i += PAQUET) {
        if (i > 0) await attendre(PAUSE_MS);
        await carte.ecrireSerie(octets.subarray(i, i + PAQUET));
      }
    } catch (err) {
      if (ecoute === celle) {
        session.retenir({ saisie: null, erreur: texteErreur(err) });
        fermer();
      }
      return false;
    }
    if (ecoute !== celle) return false;
    session.retenir({ saisie: celle.enCommande ? 'commande' : 'prete' });
    return true;
  }

  return {
    // true once the line has left; false: refused, it stays in the field.
    async envoyerLigne(texte) {
      if (!possible()) return false;
      if (!ouverte() && !(await ouvrir())) return false;
      // A tab would ask MicroPython to complete the name.
      return ecrire(new TextEncoder().encode(`${texte.replaceAll('\t', '    ')}\r`));
    },
    // Ctrl-C.
    async interrompre() {
      if (!possible()) return;
      if (ouverte()) await ecrire(Uint8Array.of(3));
      else await ouvrir();
    },
    // Ctrl-D: the board restarts, and its main.py with it.
    async redemarrer() {
      if (!possible()) return;
      rangerTrace();
      const repl = session.obtenirRepl(creerRepl);
      const jeton = session.commencer(ID_EDITEUR, {
        tache: { type: 'redemarrage', programme: true, depuis: Date.now() },
        vider: false,
      });
      const changer = (partie) => session.changer(jeton, partie);
      session.retenir({ programmeLance: true, programmeParti: true });
      changer({ etape: 'programme', message: TEXTES.carteRedemarre });
      const valide = () => session.jeton === jeton && session.etat.etape === 'programme';
      try {
        const trouvee = await trouverInvite(repl, valide);
        if (!valide()) return;
        const suite = trouvee ? await redemarrerEtSuivre({ repl, carte, session, jeton }) : 'muet';
        if (suite === 'arrete') return;
        if (suite === 'muet')
          changer({ etape: 'fini', message: null, erreur: TEXTES.carteSansReponse });
        else {
          changer({
            etape: 'fini',
            traceback: suite.erreur,
            message: suite.erreur ? TEXTES.programmeErreur : TEXTES.programmeTermine,
          });
        }
      } catch (err) {
        if (err?.name === 'ArretDemande' || !valide()) return;
        changer({ etape: 'fini', message: null, erreur: texteErreur(err) });
      }
    },
  };
}
