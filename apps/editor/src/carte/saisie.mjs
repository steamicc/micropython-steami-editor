// What is typed in the console goes to the normal REPL of the board. The REPL
// of the package brings it to its prompt (Ctrl-C, Ctrl-B); from then on, every
// byte of the board is shown, until another action starts.
//
// session.etat.saisie: null; 'ouverture' (prompt being looked for) and
// 'ecriture' (line on its way), during which nothing else can start;
// 'commande' (the board runs the line); 'prete' (at its prompt); 'bloc' (at the
// prompt of the rest of a block). session.etat.proposition: { texte }, the
// indentation of the next line of this block; another object for each line.
//
// readline() of MicroPython drops, without a word, every character beyond ASCII.
// Such a line, like several lines at once, goes by the paste mode instead
// (pyexec_friendly_repl: Ctrl-E, the text, Ctrl-D), which keeps every byte. It
// only exists at ">>> ", and does not show the value of an expression.
//
// While a program of the editor runs, a line goes to its keyboard (input()), which echoes it.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { commenceUnBloc, indentationApres, ouvreUnBloc } from './bloc.mjs';
import { texteErreur } from './tache.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { ID_EDITEUR, arreterEssai, texteSansReponse } from './essai.mjs';
import { listeAncienne } from './passages.mjs';
import { entreePossible, programmeTourne, saisiePossible } from './situation.mjs';
import { GARDE, TRACE, redemarrerEtSuivre } from './suivi.mjs';

const encodeur = new TextEncoder();
const INVITE = '>>> ';
// The normal REPL has no flow control, and echoes each character.
const PAQUET = 32;
const PAUSE_MS = 10;
// After the first prompt, the banner may still be on its way.
const CALME_MS = 100;
// A board that has just restarted misses the first Ctrl-C.
const ESSAIS = 4;

// "... " comes with the indentation that MicroPython adds.
const INVITE_BLOC = /(?:^|\n)\.\.\. *$/;
// What readline() sends to correct its line: cursor back, then erase to the end
// of the line. The cursor only goes back for that.
// eslint-disable-next-line no-control-regex
const SEQUENCE = /\x08|\x1b\[([0-9;]*)([A-Za-z])/;
// eslint-disable-next-line no-control-regex
const SEQUENCE_COUPEE = /\x1b(?:\[[0-9;]*)?$/;

const ENTETE_COLLAGE = /paste mode;[^\n]*\n=== $/;
// The paste is over or lost when the board says nothing for this long (ms).
const SILENCE_COLLAGE = 1000;

// eslint-disable-next-line no-control-regex
const CONTROLES = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
// What the field takes: a pasted Ctrl-D would restart the board.
export const nettoyer = (texte) => texte.replace(/\r\n?/g, '\n').replace(CONTROLES, '');

// eslint-disable-next-line no-control-regex
const HORS_ASCII = /[^\x00-\x7f]/;
// At "... ", readline() has already typed an indentation of its own
// (readline_auto_indent), and the first space sent would take back three of
// its spaces. It is erased first, so that the board gets the line of the field:
// a backspace takes four spaces, and does nothing on an empty line.
const EFFACER = '\x7f'.repeat(16);
// How long a line sent at once after the start of a block waits for "... ".
const ATTENTE_BLOC_MS = 300;

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

export function creerSaisie({ carte, session, journal, creerRepl, attendre = dormir }) {
  let ecoute = null; // see ecouter()
  let suiteAttendue = false; // the last line sent asks for another one

  const ouverte = () =>
    ecoute !== null && session.jeton === ecoute.jeton && session.repl === ecoute.repl;

  function fermer() {
    ecoute?.desabonner();
    ecoute = null;
  }
  // Another action started, the board left, or it restarts in a loop. A line
  // still running when the board leaves stays without an end: it is said.
  let enCommande = false;
  session.abonner(() => {
    if (ecoute && ouverte() && session.etat.saisie) enCommande = session.etat.saisie === 'commande';
    if (ecoute && (!ouverte() || session.etat.boucle)) {
      const coupee = enCommande && !carte.etat.connectee;
      fermer();
      enCommande = false;
      if (coupee) ajouterALaLigne(`${TEXTES.saisieInterrompue}\n`);
    }
  });

  const etats = () => ({ etatCarte: carte.etat, etatSession: session.etat });
  const possible = () => saisiePossible(etats());

  // The trace is shown after the output: what comes next would be above it.
  function rangerTrace() {
    const { traceback } = session.etat;
    if (!traceback) return;
    ajouterALaLigne(traceback);
    session.retenir({ traceback: null });
  }

  // The errors to come are the ones of this board: the project run on another one
  // says nothing about them.
  function oublierAutreCarte() {
    const { lancement } = session.etat;
    if (lancement && lancement.carte !== carte.numeroSerie) session.retenir({ lancement: null });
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

  // Shows what the board sends, and follows its prompt. invite: 'prete', 'bloc'
  // or null (a command runs). capture: while a text is pasted, what comes is kept
  // here instead of being shown. aSauter: the end of the paste, not shown either.
  function ecouter(jeton, repl) {
    const decodeur = new TextDecoder();
    let queue = ''; // end of the output
    let echo = false; // until the end of the line that was sent
    let coupee = ''; // start of an escape sequence
    let reponse = ''; // what the line sent printed, until the prompt
    const celle = { jeton, repl, invite: 'prete', capture: null, aSauter: '' };

    function montrer(recu) {
      let texte = coupee + recu;
      coupee = SEQUENCE_COUPEE.exec(texte)?.[0] ?? '';
      texte = texte.slice(0, texte.length - coupee.length);
      while (texte) {
        const s = SEQUENCE.exec(texte);
        const avant = s ? texte.slice(0, s.index) : texte;
        if (avant) journal.ajouter(avant);
        reponse = (reponse + avant).slice(-GARDE);
        if (avant.includes('\n')) echo = false;
        queue = (queue + avant).slice(-200);
        if (!s) break;
        const recul = s[2] === undefined ? 1 : s[2] === 'D' ? Number(s[1] || 1) : 0;
        const n = Math.min(recul, queue.length - queue.lastIndexOf('\n') - 1);
        if (n) {
          journal.effacer(n);
          queue = queue.slice(0, -n);
        }
        texte = texte.slice(s.index + s[0].length);
      }
      if (echo) celle.invite = null;
      else
        celle.invite = queue.endsWith(INVITE) ? 'prete' : INVITE_BLOC.test(queue) ? 'bloc' : null;
      // The error of the line is whole: the prompt comes after it.
      if (celle.invite === 'prete' && reponse) {
        const trace = TRACE.exec(reponse.slice(0, -INVITE.length))?.[0];
        if (trace) session.retenir({ traceConsole: trace });
        reponse = '';
      }
      const { saisie } = session.etat;
      const suivante = celle.invite ?? 'commande';
      if (['commande', 'prete', 'bloc'].includes(saisie) && saisie !== suivante) {
        session.retenir({ saisie: suivante });
      }
    }

    celle.desabonner = carte.ecouterSerie((octets) => {
      let texte = decodeur.decode(octets, { stream: true });
      if (celle.capture !== null) {
        celle.capture += texte;
        return;
      }
      while (celle.aSauter && texte) {
        if (texte[0] !== celle.aSauter[0]) celle.aSauter = '';
        else {
          celle.aSauter = celle.aSauter.slice(1);
          texte = texte.slice(1);
        }
      }
      if (texte) montrer(texte);
    });
    // What was sent: its echo, up to its line end, is not a prompt.
    celle.oublier = () => {
      celle.invite = null;
      reponse = '';
      echo = true;
    };
    celle.finirCollage = () => {
      celle.capture = null;
      celle.aSauter = '\r\n';
      queue = '\n';
      echo = false;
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
        session.retenir({ saisie: null, erreur: texteSansReponse(session) });
        return false;
      }
    } catch (err) {
      if (valide()) session.retenir({ saisie: null, erreur: texteErreur(err) });
      return false;
    }
    rangerTrace();
    oublierAutreCarte();
    ajouterALaLigne(INVITE);
    ecoute = ecouter(jeton, repl);
    session.retenir({ saisie: 'prete' });
    return true;
  }

  async function parPaquets(octets) {
    for (let i = 0; i < octets.length; i += PAQUET) {
      if (i > 0) await attendre(PAUSE_MS);
      await carte.ecrireSerie(octets.subarray(i, i + PAQUET));
    }
  }

  // Waits for the board to have sent this, and nothing else. false: it did not.
  async function recevoir(celle, complet) {
    let vu = -1;
    for (let calme = 0; calme < SILENCE_COLLAGE; calme += PAUSE_MS) {
      if (ecoute !== celle) return false;
      if (complet(celle.capture)) return true;
      if (celle.capture.length !== vu) {
        vu = celle.capture.length;
        calme = 0;
      }
      await attendre(PAUSE_MS);
    }
    return false;
  }

  // Nothing runs before Ctrl-D: the echo is compared first, for a byte may be
  // lost (no flow control), or the ">>> " be the one of a program.
  async function coller(celle, texte) {
    const lignes = texte.split('\n');
    celle.capture = '';
    await carte.ecrireSerie(Uint8Array.of(5));
    let recu = await recevoir(celle, (c) => ENTETE_COLLAGE.test(c));
    if (recu) {
      celle.capture = '';
      await parPaquets(encodeur.encode(lignes.join('\r')));
      const echo = lignes.join('\r\n=== ');
      recu = await recevoir(celle, (c) => c === echo);
    }
    if (ecoute !== celle) return false;
    if (!recu) {
      await carte.ecrireSerie(Uint8Array.of(3));
      throw new ErreurLecteur(TEXTES.saisieCollageEchec);
    }
    journal.ajouter(`${lignes.join('\n... ')}\n`);
    celle.finirCollage();
    await carte.ecrireSerie(Uint8Array.of(4));
    return true;
  }

  // partir(celle): sends the bytes. ligne: what the board gets as one line.
  async function ecrire(partir, ligne = '') {
    const celle = ecoute;
    suiteAttendue = ouvreUnBloc(ligne) || (session.etat.saisie === 'bloc' && ligne.trim() !== '');
    celle.oublier();
    const { flash } = session.etat;
    session.retenir({
      saisie: 'ecriture',
      proposition: { texte: indentationApres(ligne) },
      traceConsole: null,
      message: null,
      erreur: null,
      remis: null,
      // The line may change the files.
      flash: listeAncienne(flash),
    });
    try {
      await partir(celle);
    } catch (err) {
      if (ecoute === celle) {
        session.retenir({ saisie: null, erreur: texteErreur(err) });
        fermer();
      }
      return false;
    }
    if (ecoute !== celle) return false;
    session.retenir({ saisie: celle.invite ?? 'commande' });
    return true;
  }

  // Why the board cannot take this text now, or null.
  function refus(texte) {
    const lignes = texte.includes('\n');
    if (!lignes && !HORS_ASCII.test(texte)) return null;
    const { saisie } = session.etat;
    if (saisie === 'commande') return TEXTES.saisieRefusReponse;
    if (saisie === 'bloc') return TEXTES.saisieRefusBloc;
    return !lignes && commenceUnBloc(texte) ? TEXTES.saisieRefusDebut : null;
  }

  // One at a time: typed while the prompt is looked for, or while another line
  // leaves, a line goes after it.
  let file = Promise.resolve();
  function enFile(travail) {
    const suite = file.then(travail);
    file = suite.catch(() => {});
    return suite;
  }

  async function attendreBloc() {
    const celle = ecoute;
    for (let t = 0; t < ATTENTE_BLOC_MS; t += PAUSE_MS) {
      if (ecoute !== celle || celle.invite !== null) return;
      await attendre(PAUSE_MS);
    }
  }

  // Refused with an accent, which input() would drop without a word. The error of the refusal
  // goes with the next answer.
  async function repondre(saisi) {
    const texte = nettoyer(saisi).replaceAll('\t', '    ');
    if (HORS_ASCII.test(texte)) {
      session.retenir({ erreur: TEXTES.saisieRefusEntree });
      return false;
    }
    if (session.etat.erreur === TEXTES.saisieRefusEntree) session.retenir({ erreur: null });
    const { jeton } = session;
    try {
      for (const ligne of texte.split('\n')) {
        // The program may end between two lines: the rest would be typed at the prompt.
        if (session.jeton !== jeton || !entreePossible(etats())) return false;
        await parPaquets(encodeur.encode(`${ligne}\r`));
      }
    } catch (err) {
      if (session.jeton === jeton) session.retenir({ erreur: texteErreur(err) });
      return false;
    }
    return true;
  }

  async function envoyerLigne(saisi, vue) {
    if (entreePossible(etats())) return repondre(saisi);
    if (!possible()) return false;
    let texte = nettoyer(saisi).replace(/\n\s*$/, '');
    if (ouverte() && suiteAttendue) await attendreBloc();
    if (!possible()) return false;
    const bloc = ouverte() && session.etat.saisie === 'bloc';
    if (bloc && !texte.includes('\n')) {
      const { proposition } = session.etat;
      // Nothing but spaces ends the block, as an empty line.
      if (texte.trim() === '') texte = '';
      else if (vue !== proposition && !/^\s/.test(texte)) texte = proposition.texte + texte;
    }
    const erreur = refus(texte);
    if (erreur) {
      session.retenir({ message: null, erreur });
      return false;
    }
    if (!ouverte() && !(await ouvrir())) return false;
    if (texte.includes('\n') || HORS_ASCII.test(texte)) {
      return ecrire((celle) => coller(celle, texte));
    }
    // A tab would ask MicroPython to complete the name.
    const ligne = texte.replaceAll('\t', '    ');
    return ecrire(() => parPaquets(encodeur.encode(`${bloc ? EFFACER : ''}${ligne}\r`)), ligne);
  }

  return {
    // true once the text has left; false: refused, it stays in the field.
    // vue: the proposition that was in the field; without the one of now, the
    // line was typed before it came, and gets it as at the prompt of the board.
    envoyerLigne: (texte, vue) => enFile(() => envoyerLigne(texte, vue)),
    // Ctrl-C.
    interrompre: () =>
      enFile(async () => {
        if (entreePossible(etats())) {
          await arreterEssai(session);
          return;
        }
        if (!possible()) return;
        if (ouverte()) await ecrire(() => carte.ecrireSerie(Uint8Array.of(3)));
        else await ouvrir();
      }),
    // Ctrl-D: the board restarts, and its main.py with it. A program that runs
    // is stopped first, as Ctrl-D does nothing in it.
    async redemarrer() {
      await file;
      if (programmeTourne(session.etat) && !(await arreterEssai(session))) return;
      if (!possible()) return;
      rangerTrace();
      oublierAutreCarte();
      const repl = session.obtenirRepl(creerRepl);
      const jeton = session.commencer(ID_EDITEUR, {
        tache: { type: 'redemarrage', programme: true, depuis: Date.now() },
        vider: false,
      });
      const changer = (partie) => session.changer(jeton, partie);
      session.retenir({ programmeLance: true, programmeParti: true, traceConsole: null });
      changer({ etape: 'programme', message: TEXTES.carteRedemarre });
      const valide = () => session.jeton === jeton && session.etat.etape === 'programme';
      try {
        const trouvee = await trouverInvite(repl, valide);
        if (!valide()) return;
        const suite = trouvee ? await redemarrerEtSuivre({ repl, carte, session, jeton }) : 'muet';
        if (suite === 'arrete') return;
        if (suite === 'muet')
          changer({ etape: 'fini', message: null, erreur: texteSansReponse(session) });
        else if (suite === 'boucle') changer({ etape: 'fini', message: null });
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
