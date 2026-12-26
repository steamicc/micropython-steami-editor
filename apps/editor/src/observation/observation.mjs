// The observation of a line of the program on the board: the observer is installed
// (carte.mjs), main.py leaves with marks around the line (marques.mjs), the messages of the
// board are taken out of the console, then what still waits there is asked for. Neither DOM
// nor React: useCarte.js wires it, and essai.mjs gives its REPL to the run of the package.
//
// The state, null without an observation:
//   { essai (its number), projet, ligne, phase: 'attente' | 'recue' | 'finie', passage, passages,
//     bus ('i2c', 'serie' or 'jacdac', that of echanges and of probleme), modules (of the Jacdac
//     line, those told so far: { [identifier]: classes of their services }), echanges (in
//     Jacdac, also what is no exchange of the line: background, events), rang (of the capture
//     shown), sansFin (the end of its line was not seen),
//     memoireApres (the program lacked memory after a capture), noms (the variables read at the
//     end of the line, null when it cannot be marked), affecte (whether it sets any, read or
//     not), valeur ({ passage, textes } of the passage of the capture shown, or null), derniere
//     (that of the latest passage, or null), capture, probleme: null | 'memoire' | 'dma' |
//     'reglage' | 'points' | 'SCL' | 'SDA' | 'vide' | 'vide-debut' (no exchange, and the capture
//     stops before the end of the line) | 'jamais' | 'arretee' | 'redemarree' | 'nom' | 'refus'
//     (line not marked) | 'preparation' (observer not installed) | 'perdue' (nothing came back,
//     or the capture was lost on the way) | 'sans-capture' (stopped before any capture began),
//     incomplete (the memory was full, and the end of the line may be missing) }
import { controler, decoderI2c, ligneBloquee } from '../bus/i2c.mjs';
import { decoderJacdac } from '../bus/jacdac.mjs';
import { decoderSerie, finDuProgrammeVue } from '../bus/serie.mjs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { SCRIPT_FIN, scriptInstallation } from './carte.mjs';
import { marquage, marquer, nomPris } from './marques.mjs';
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

// The bus at rest (both lines high) during the last 5 ms of the capture.
function finAuRepos({ frequence, suites }) {
  const [niveau, duree] = suites.at(-1) ?? [];
  return niveau === 3 && duree >= frequence * 0.005;
}

// Of the exchanges of the Jacdac line, those that the board made. A doubtful frame may be one. A
// frame that the end of the line cuts is not: the board sends its own whole before it goes on.
const DE_LA_CARTE = ['lecture', 'ecriture', 'commande'];
const parLaCarte = (e) => DE_LA_CARTE.includes(e.genre) || Boolean(e.douteux);
// The flag, in the fourth byte of a frame, of a request that wants an acknowledge.
const ACCUSE_DEMANDE = 2;
const sansReponse = ({ genre, parties: [demande, reponse] }) =>
  !reponse && (genre === 'lecture' || Boolean(demande.octets[3] & ACCUSE_DEMANDE));

// What differs from one bus to the other. compte: the exchanges that are of the line, all of them
// by default. enAttente: those that a full memory may have cut before their end. finVue: nothing
// is missing from a full capture that the command of the end brought back. A quiet serial line
// does not tell it, the program may only be waiting. An idle serial line is high, no line of it
// can be stuck; a doubt ends its decoding, so what follows is lost.
const BUS = {
  i2c: {
    decoder: decoderI2c,
    bloquee: ligneBloquee,
    finVue: finAuRepos,
    partiel: (e) => e.coupe,
    // The exchange that failed, of a sensor that no longer answers, is what is looked for.
    finExigee: false,
  },
  serie: {
    decoder: decoderSerie,
    bloquee: () => null,
    finVue: finDuProgrammeVue,
    partiel: (e) => e.coupe || e.douteux,
    // Left by an error, a line has in its capture what other lines sent.
    finExigee: true,
  },
  jacdac: {
    decoder: decoderJacdac,
    bloquee: () => null,
    // Never seen: between two requests of the same line, the library may wait for longer than a
    // capture (a sensor to wake, a module that does not answer), and the frames of the modules
    // come at any time.
    finVue: () => false,
    partiel: (e) => e.coupe || e.douteux,
    compte: parLaCarte,
    enAttente: sansReponse,
    finExigee: true,
  },
};

// How much a capture tells: nothing (a defect or no exchange), a part of the line, or all of it.
const RIEN = 0;
const PARTIE = 1;
const TOUT = 2;
// { rang, detail }, detail: what tells apart two captures of the same rank, the greatest first.
// Without anything: a defect, then no exchange at the start of the line, then none in it. A part:
// the whole messages, then the bytes. echanges: those of the line.
function noter(defaut, echanges, manque, { partiel, enAttente = () => false }) {
  if (defaut) return { rang: RIEN, detail: [0] };
  if (!echanges.length) return { rang: RIEN, detail: [manque ? 1 : 2] };
  if (!manque && !echanges.some(partiel)) return { rang: TOUT, detail: [] };
  const octets = echanges.flatMap((e) => e.parties).reduce((n, p) => n + p.octets.length, 0);
  const entiers = echanges.filter((e) => !partiel(e) && !(manque && enAttente(e)));
  return { rang: PARTIE, detail: [entiers.length, octets] };
}

// Whether the second capture leaves the first one shown. The first one holds the preparation of
// the sensor, and its I2C window is wider: the second one takes its place only if it tells more,
// or as much when that is all or nothing; finExigee: and not if it alone did not see its line end.
function garderPremiere(premiere, seconde, finExigee) {
  if (premiere.rang !== seconde.rang) return seconde.rang < premiere.rang;
  const i = premiere.detail.findIndex((n, k) => n !== seconde.detail[k]);
  if (premiere.rang === RIEN && i >= 0) return seconde.detail[i] < premiere.detail[i];
  if (finExigee && !premiere.sansFin && seconde.sansFin) return true;
  return premiere.rang === PARTIE && !(i >= 0 && seconde.detail[i] > premiere.detail[i]);
}

const sansTraces = (texte) => {
  const filtre = creerSansTraces();
  return filtre.ajouter(texte) + filtre.finir();
};

// Whether a file of the project needs a library: the board or the bus is then begun before the
// program, unless the project has a file of that name. motif: the modules of the library.
const importe = (fichiers, bibliotheque, motif = bibliotheque) => {
  const ligne = new RegExp(
    `^[ \\t]*(?:from[ \\t]+${motif}\\b|import[ \\t]+(?:[\\w.]+[ \\t]*,[ \\t]*)*${motif}\\b)`,
    'm',
  );
  return (
    !fichiers.some((f) => f.nom === `${bibliotheque}.py`) &&
    fichiers.some(({ nom, contenu }) => nom.endsWith('.py') && ligne.test(contenu))
  );
};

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
    // Stopped before any capture began: the line was perhaps never reached.
    const raison = probleme === 'arretee' && !courante?.entete ? 'sans-capture' : probleme;
    changer({
      phase: 'finie',
      probleme: etat.capture ? etat.probleme : (etat.probleme ?? raison),
    });
  }

  // projet: { id, fichiers }. bus: the one observed, until the next observation.
  // false: the project uses the name of the mark, nothing may leave.
  function commencer({ ligne, projet, bus = 'i2c' }) {
    jeton++;
    const source = projet.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
    const pris = nomPris(projet.fichiers);
    // What marques.mjs knows of the line; null when it cannot be marked.
    const marque = pris ? null : marquage(source, ligne, projet.fichiers);
    courante = {
      ligne: marque?.ligne ?? null,
      bus,
      steami: importe(projet.fichiers, 'steami'),
      jacdac: importe(projet.fichiers, 'jacdac', 'jacdac(?:_\\w+)?'),
      suite: marque?.suite,
      noms: marque?.noms.length ?? 0,
      // Whether the header of a capture of the line was received.
      entete: false,
      // Passage -> value, for those that have a capture.
      valeurs: {},
    };
    poser({
      essai: jeton,
      projet: projet.id,
      bus,
      ligne: marque?.ligne ?? ligne,
      noms: marque?.noms ?? null,
      affecte: marque?.affecte ?? false,
      valeur: null,
      derniere: null,
      phase: pris ? 'finie' : 'attente',
      passage: null,
      passages: null,
      modules: {},
      echanges: [],
      capture: null,
      incomplete: false,
      rang: RIEN,
      sansFin: false,
      memoireApres: false,
      probleme: pris ? 'nom' : null,
    });
    return !pris;
  }

  // aLaFin: received from the command of the end. A line that raised has no mark at its
  // end: the capture then goes on over the idle bus until the memory is full.
  function surCapture({ ligne, passage, capture }, aLaFin) {
    if (ligne !== etat.ligne) return;
    const regles = BUS[courante.bus];
    const { decoder, bloquee, finVue, compte = () => true, finExigee } = regles;
    const defaut = controler(capture) ?? bloquee(capture);
    const pendant = { ligne, passage };
    const echanges = defaut
      ? []
      : decoder(capture, { modules: etat.modules }).map((e) => ({ ...e, pendant }));
    const siens = echanges.filter(compte);
    const manque = capture.pleine && !(aLaFin && finVue(capture));
    // Without any exchange, a capture that stops too early says nothing of the rest of the line.
    const vide = !defaut && !siens.length;
    const note = { ...noter(defaut, siens, manque, regles), sansFin: Boolean(capture.sansFin) };
    if (passage === 2 && etat.capture && garderPremiere(courante.note, note, finExigee)) return;
    courante.note = note;
    changer({
      rang: note.rang,
      sansFin: note.sansFin,
      phase: etat.phase === 'finie' ? 'finie' : 'recue',
      passage,
      capture,
      valeur: courante.valeurs[passage] ?? null,
      echanges,
      incomplete: manque && !vide,
      probleme: defaut ?? (vide ? (manque ? 'vide-debut' : 'vide') : null),
    });
  }

  function surValeur({ ligne, passage, textes }) {
    if (ligne !== etat.ligne || textes.length !== etat.noms?.length) return;
    const valeur = { passage, textes };
    // It may come before its capture, or after: only the first two passages have one.
    if (passage <= 2) courante.valeurs[passage] = valeur;
    changer({
      valeur: courante.valeurs[etat.passage] ?? null,
      derniere: etat.derniere?.passage > passage ? etat.derniere : valeur,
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
      let aLaFin = false;
      const releve = creerReleve({
        surCapture: (c) => actuelle() && surCapture(c, aLaFin),
        surFin: ({ passages }) => actuelle() && changer({ passages }),
        surEtat: (e) => (installation = e),
        surValeur: (v) => actuelle() && surValeur(v),
        surModules: (table) => actuelle() && changer({ modules: { ...etat.modules, ...table } }),
      });
      // A command, with the messages of the board and its lines taken out of what it prints.
      async function commande(texte, suite, installe = false) {
        const filtre = creerFiltre(
          (m) => {
            if (m.type === 'absent') absent = true;
            else {
              if (m.type === 'capture' && actuelle() && m.ligne === etat.ligne) {
                mienne.entete = true;
              }
              releve.recevoir(m);
            }
          },
          // Once the program runs, captures and values come. A lost value says nothing of
          // the capture; else one is lost if none is there. So is it said for the modules, until
          // their capture comes: the loss may have gone on over its header.
          (morceau) => {
            if (installe || morceau.startsWith('\x1e{"type":"valeur"')) return;
            releve.perdre();
            if (actuelle() && !etat.capture) changer({ probleme: 'perdue' });
          },
        );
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
        const { steami, noms, bus, jacdac } = mienne;
        const script = scriptInstallation({ steami, noms, bus, jacdac });
        const fin = await commande(script, { interne: true, retrouverFin: true }, true);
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
        aLaFin = true;
        try {
          await commande(SCRIPT_FIN, { interne: true, retrouverFin: true });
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
    // An error that the program does not catch ended the line: nothing ran after it. Said only
    // of the capture of the last passage.
    const finieParErreur =
      !arrete &&
      !courante.suite &&
      etat.passage === etat.passages &&
      erreur?.includes(`File "<stdin>", line ${etat.ligne}, `);
    if (etat.capture && finieParErreur) changer({ sansFin: false });
    if (erreur?.includes('MemoryError')) {
      // The observer holds memory: the program may well run without it.
      changer({
        phase: 'finie',
        ...(etat.capture ? { memoireApres: true } : { probleme: 'memoire' }),
      });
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
