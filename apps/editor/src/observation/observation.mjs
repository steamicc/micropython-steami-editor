// The observation of a line of the program on the board: the observer is installed
// (carte.mjs), main.py leaves with marks around the line (marques.mjs), the messages of the
// board are taken out of the console, then what still waits there is asked for. Neither DOM
// nor React: useCarte.js wires it, and essai.mjs gives its REPL to the run of the package.
//
// The state, null without an observation:
//   { essai (its number), projet, ligne, phase: 'attente' | 'recue' | 'finie', passage, passages, echanges,
//     capture, probleme: null | 'memoire' | 'dma' | 'reglage' | 'points' | 'SCL' | 'SDA' |
//     'vide' | 'jamais' | 'arretee' | 'redemarree' | 'nom' | 'refus' (line not marked) |
//     'preparation' (observer not installed) | 'perdue' (nothing came back) }
import { controler, decoderI2c, ligneBloquee } from '../bus/i2c.mjs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { SCRIPT_FIN, scriptInstallation } from './carte.mjs';
import { ligneObservable, marquer, nomPris } from './marques.mjs';
import { creerFiltre } from './messages.mjs';
import { creerReleve } from './releve.mjs';

// The lines of a traceback that are those of the observer: a program stopped while its
// capture was being sent. MicroPython prints no source line under them.
const DE_L_OBSERVATEUR = '  File "_obs", line ';

// The output without these lines, which may arrive in pieces.
function creerSansTraces() {
  // The start of a line that may be one of them, not shown yet.
  let attente = '';
  let debutDeLigne = true;
  function ajouter(texte) {
    let reste = attente + texte;
    let montre = '';
    attente = '';
    while (reste) {
      const saut = reste.indexOf('\n');
      const ligne = saut < 0 ? reste : reste.slice(0, saut + 1);
      const retiree = debutDeLigne && ligne.startsWith(DE_L_OBSERVATEUR);
      if (saut < 0 && debutDeLigne && (retiree || DE_L_OBSERVATEUR.startsWith(ligne))) {
        attente = ligne;
        break;
      }
      if (!retiree) montre += ligne;
      debutDeLigne = saut >= 0;
      reste = reste.slice(ligne.length);
    }
    return montre;
  }
  function finir() {
    const reste = attente.startsWith(DE_L_OBSERVATEUR) ? '' : attente;
    attente = '';
    return reste;
  }
  return { ajouter, finir };
}

const sansTraces = (texte) => {
  const filtre = creerSansTraces();
  return filtre.ajouter(texte) + filtre.finir();
};

// Whether a file of the project needs steami: the board is then begun before the program,
// unless the project has a steami of its own.
const importeSteami = (fichiers) =>
  !fichiers.some((f) => f.nom === 'steami.py') &&
  fichiers.some(
    ({ nom, contenu }) =>
      nom.endsWith('.py') &&
      /^[ \t]*(?:from[ \t]+steami\b|import[ \t]+(?:[\w.]+[ \t]*,[ \t]*)*steami\b)/m.test(contenu),
  );

export function creerObservation({ surChangement = () => {} } = {}) {
  let etat = null;
  // What the run under way needs; replaced by the next observation, and by none.
  let courante = null;
  let jeton = 0;

  function poser(suivant) {
    etat = suivant;
    surChangement();
  }
  const changer = (partie) => poser({ ...etat, ...partie });

  function fermer() {
    jeton++;
    courante = null;
    if (etat) poser(null);
  }

  // The run is over for the observation. What was received stays; else probleme says why
  // nothing was.
  function abandonner(probleme, pour = jeton) {
    if (pour !== jeton || !etat || etat.phase === 'finie') return;
    changer({
      phase: 'finie',
      probleme: etat.capture ? etat.probleme : (etat.probleme ?? probleme),
    });
  }

  // projet: { id, fichiers }. false: the project uses the name of the mark, nothing may leave.
  function commencer({ ligne, projet }) {
    jeton++;
    const source = projet.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
    const pris = nomPris(projet.fichiers);
    const observable = pris ? {} : ligneObservable(source, ligne);
    courante = {
      ligne: observable.ligne ?? null,
      steami: importeSteami(projet.fichiers),
    };
    poser({
      essai: jeton,
      projet: projet.id,
      ligne: observable.ligne ?? ligne,
      phase: pris ? 'finie' : 'attente',
      passage: null,
      passages: null,
      echanges: [],
      capture: null,
      probleme: pris ? 'nom' : null,
    });
    return !pris;
  }

  function surCapture({ ligne, passage, capture }) {
    if (ligne !== etat.ligne) return;
    const defaut = controler(capture) ?? ligneBloquee(capture);
    const pendant = { ligne, passage };
    const echanges = defaut ? [] : decoderI2c(capture).map((e) => ({ ...e, pendant }));
    changer({
      phase: etat.phase === 'finie' ? 'finie' : 'recue',
      passage,
      capture,
      echanges,
      probleme: defaut ?? (echanges.length ? null : 'vide'),
    });
  }

  // The REPL of a run: executer() does the observation around the program, and gives its
  // end, without what the observer adds to it. Every other command is that of repl.
  function envelopper(repl) {
    const mienne = courante;
    const pour = jeton;
    if (!mienne) return repl;
    const actuelle = () => pour === jeton;

    async function executerObserve(code, options = {}) {
      const { surSortie } = options;
      if (mienne.ligne === null) {
        if (actuelle()) changer({ probleme: 'refus' });
        const fin = await repl.executer(code, options);
        abandonner('refus', pour);
        return fin;
      }
      let installation = null; // 'pret' or 'memoire'
      let absent = false;
      const releve = creerReleve({
        surCapture: (c) => actuelle() && surCapture(c),
        surFin: ({ passages }) => actuelle() && changer({ passages }),
        surEtat: (e) => (installation = e),
      });
      // A command, with the messages of the board and its lines taken out of what it prints.
      async function commande(texte, suite) {
        const filtre = creerFiltre((m) => {
          if (m.type === 'absent') absent = true;
          else releve.recevoir(m);
        });
        const traces = creerSansTraces();
        const montrer = (t) => t && surSortie?.(t);
        try {
          const fin = await repl.executer(texte, {
            ...suite,
            surSortie: (t) => montrer(traces.ajouter(filtre.ajouter(t))),
          });
          return fin.erreur ? { ...fin, erreur: sansTraces(fin.erreur) } : fin;
        } finally {
          montrer(traces.ajouter(filtre.finir()) + traces.finir());
        }
      }

      try {
        const fin = await commande(scriptInstallation({ steami: mienne.steami }), {
          interne: true,
        });
        // Arrêter: the program must not leave.
        if (fin.arrete) {
          abandonner('arretee', pour);
          return fin;
        }
      } catch {
        // Without an observer, the program runs as it is; a lost link shows with it.
        installation = null;
      }
      const marquee = installation === 'pret';
      const sansMarques = installation === 'memoire' ? 'memoire' : 'preparation';
      // Said at once: the program may have no end.
      if (!marquee && actuelle()) changer({ probleme: sansMarques });
      let fin;
      try {
        fin = await commande(marquee ? marquer(code, [mienne.ligne]) : code, options);
      } catch (err) {
        abandonner(marquee ? 'perdue' : sansMarques, pour);
        throw err;
      }
      // Not after Arrêter: the board is reset.
      if (marquee && !fin.arrete && actuelle()) {
        try {
          await commande(SCRIPT_FIN, { interne: true });
        } catch {
          // The result of the program stays.
        }
      }
      if (actuelle()) conclure(fin, marquee ? null : sansMarques, absent);
      return fin;
    }

    return { ...repl, executer: executerObserve };
  }

  // The program ended: what to say of the observation.
  function conclure({ arrete, erreur }, sansMarques, absent) {
    if (etat.phase === 'finie') return;
    if (erreur?.includes('MemoryError')) {
      changer({ phase: 'finie', probleme: 'memoire' });
      return;
    }
    const interrompu = arrete || erreur?.includes('KeyboardInterrupt');
    let raison = 'perdue';
    if (sansMarques) raison = sansMarques;
    else if (absent) raison = 'redemarree';
    else if (etat.passages === 0) raison = 'jamais';
    else if (interrompu) raison = 'arretee';
    // The line was reached, and the observer gave its sending up.
    else if (etat.passages > 0) raison = 'memoire';
    abandonner(raison);
  }

  return {
    get etat() {
      return etat;
    },
    // Tells the observations apart, for abandonner().
    get jeton() {
      return jeton;
    },
    commencer,
    envelopper,
    abandonner,
    fermer,
  };
}
