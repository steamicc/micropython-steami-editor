// A main.py that ends with sys.exit() (or raise SystemExit, machine.soft_reset())
// makes MicroPython restart, and run it again, for ever (boardctrl_run_main_py in
// boardctrl.c): the prompt never comes. This file tells such a board, and takes it
// back. A main.py that resets the core (machine.reset()) loops too, but the board
// prints nothing after a hardware reset (main.c): reset.mjs tells it by the flag
// of the debug unit, and session.etat.boucle is then BOUCLE_MATERIELLE.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { TEXTES } from '../textes/fr.mjs';
import { finirBoucle } from './passages.mjs';
import { essaiTourne, ligneEnRoute } from './situation.mjs';

// What the board says each time (main.c).
const REDEMARRAGE = /MPY: sync filesystems\r?\nMPY: soft reboot\r?\n/;
const INVITE = /(?:>>> |raw REPL; CTRL-B to exit)/;
// One restart is normal, and a program may print this text: it takes several, in
// a short time, without a prompt.
const NOMBRE = 3;
const FENETRE_MS = 5000;
// As long as a restart is not older, the next one may come.
const RYTHME_MS = FENETRE_MS / (NOMBRE - 1);

// Finds the restarts and the prompts in what the board sends.
// ajouter(text, time) gives the events: [{ type: 'redemarrage' | 'invite', quand }].
function creerTri() {
  let queue = '';
  return {
    ajouter(texte, quand) {
      const evenements = [];
      queue += texte;
      for (;;) {
        const r = REDEMARRAGE.exec(queue);
        const i = INVITE.exec(queue);
        const premier = !i || (r && r.index < i.index) ? r : i;
        if (!premier) break;
        evenements.push({ type: premier === r ? 'redemarrage' : 'invite', quand });
        queue = queue.slice(premier.index + premier[0].length);
      }
      queue = queue.slice(-60);
      return evenements;
    },
  };
}

const ecouter = (carte, maintenant, surEvenement, surOctets = () => {}) => {
  const decodeur = new TextDecoder();
  const tri = creerTri();
  return carte.ecouterSerie((octets) => {
    const quand = maintenant();
    surOctets(quand);
    for (const e of tri.ajouter(decodeur.decode(octets, { stream: true }), quand)) {
      surEvenement(e);
    }
  });
};

// session.etat.boucle of a loop of hardware resets (true for the others).
export const BOUCLE_MATERIELLE = 'reset';
// Longer than one turn of such a loop: about 2.3 s on a V1c, with MicroPython
// v0.79.1 (trial of issue 260).
const TOUR_MATERIEL_MS = 3000;

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));
const horloge = () => performance.now();

// Does the core restart again and again? Its flag is sticky: raised at the first
// read, it may tell an old reset; raised again one turn later, it is a loop.
// Not raised at first: no reset since the last read, nothing to wait for.
// ancien: a reset is known to have come before (the connection): the flag is only
// read, to forget it; the next failure tells a loop.
async function resetsEnBoucle(carte, attendre, ancien) {
  if (!carte.lireResetCoeur || (await carte.lireResetCoeur()) !== true) return false;
  if (ancien) return false;
  await attendre(TOUR_MATERIEL_MS);
  return (await carte.lireResetCoeur()) === true && carte.etat.connectee;
}

// Follows the board as long as the page lives, and keeps session.etat.boucle:
// true while its program restarts in a loop.
export function surveillerBoucle({ carte, session, attendre = dormir, maintenant = horloge }) {
  let vus = [];
  ecouter(carte, maintenant, ({ type, quand }) => {
    if (type === 'invite') {
      vus = [];
      if (session.etat.boucle) finirBoucle(session);
      return;
    }
    // Essayer runs its program in the raw REPL, which never runs main.py.
    if (essaiTourne(session.etat)) return;
    vus = [...vus, quand].filter((t) => quand - t <= FENETRE_MS).slice(-NOMBRE);
    if (vus.length < NOMBRE || session.etat.boucle) return;
    const { saisie } = session.etat;
    session.retenir({
      boucle: true,
      programmeLance: true,
      saisie: ligneEnRoute(session.etat) ? saisie : null,
    });
  });
  return {
    // Is it a loop, when the board did not answer? Waits for the next restarts if
    // there was one just before. resetAncien: see resetsEnBoucle.
    async confirmer({ resetAncien = false } = {}) {
      while (!session.etat.boucle && vus.length && maintenant() - vus.at(-1) < RYTHME_MS) {
        await attendre(20);
      }
      if (!session.etat.boucle && (await resetsEnBoucle(carte, attendre, resetAncien))) {
        session.retenir({ boucle: BOUCLE_MATERIELLE, programmeLance: true });
      }
      return Boolean(session.etat.boucle);
    },
  };
}

// Ctrl-C only acts while main.py runs, often for about a millisecond out of the
// 400 of a turn. Everywhere else it goes into the buffer of the REPL port, 260
// bytes that a soft restart does not empty (main.c, uart.c): once full, the port
// stops listening, and no Ctrl-C can act any more before a hardware reset. A steady
// flow would fill it in 22 ms. So each try sends less than that, all at the
// moment when main.py should run, and the next try starts with such a reset.
const SALVE = new Uint8Array(248).fill(3);
// How long before the next "soft reboot" the burst starts (ms). It lasts 21 ms, and
// main.py ends about 10 ms before this text reaches the page. The moment is only
// known within a few ms: each try moves it.
const AVANCES_MS = [25, 35, 15, 45, 25, 5, 60];
const PAS_MS = 4;
// After an error, the board flashes its LEDs for 1.5 s before its prompt.
const ISSUE_MS = 4000;
const CALME_MS = 150;

export const LIMITE_REPRISE_MS = 30_000;

// A loop of hardware resets empties the buffer of the port at each turn, and
// nothing tells when main.py runs: one Ctrl-C at a time, a few ms apart, reaches
// it before the buffer is full. Trial of issue 260 on a V1c: 2 to 8 ms stopped it
// each time, in 2.4 to 7.4 s; 1 ms never did.
const CTRL_C = Uint8Array.of(3);
const ESPACEMENT_MS = 4;

// The reset is only safe between "soft reboot" and main.py: later, main.py may be
// writing a file, and a page of /flash being erased. So the page must have read
// this text at once: not later than this before the reset (ms), and with timers
// on time for some while before. The browser rounds them up to a second when the
// tab is hidden, the ones that read the port too: the text may then be old.
const FRAIS_MS = 30;
const RETARD_MS = 30;
const APRES_RETARD_MS = 200;

const pageCachee = () => typeof document !== 'undefined' && document.hidden;

// A DAPLink older than the reset (release 2026-11-25) ignores it without an error,
// and the package does not tell. The version command came one release later
// (2026-11-25.3): without an answer, the reset is not sure, and not used. The
// second question: no answer may also be an error on the way.
const saitRedemarrer = async (carte) =>
  Boolean((await carte.lireVersionDaplink()) ?? (await carte.lireVersionDaplink()));

// Takes back a board whose program restarts in a loop, without changing its files:
// 'libre' (at its prompt), 'calme' (it does not restart any more), 'echec' (limit
// reached), 'bloquee' (its port is full, and its DAPLink may not reset it),
// 'ralentie' (the page is too slow, or too late for any burst), 'annulee' (continuer()
// says no) or 'perdue' (board unplugged). While the page is hidden (cachee()),
// nothing leaves and the time does not count: surPause(true), then surPause(false).
// materiel: a loop of hardware resets (BOUCLE_MATERIELLE).
export async function reprendre({
  carte,
  materiel = false,
  continuer = () => true,
  attendre = dormir,
  maintenant = horloge,
  limite = LIMITE_REPRISE_MS,
  cachee = pageCachee,
  surPause = () => {},
}) {
  const debut = maintenant();
  let pause = 0; // time hidden
  let perdu = 0; // time lost by late timers
  let retard = debut; // end of the last one
  let redemarrages = [];
  let invite = false;
  let dernier = debut;
  const temps = () => maintenant() - debut - pause - perdu;

  const arret = () => {
    if (!carte.etat.connectee) return 'perdue';
    if (!continuer()) return 'annulee';
    if (invite) return 'libre';
    return perdu > limite ? 'ralentie' : null;
  };
  function noterRetard(trop) {
    if (trop <= RETARD_MS) return;
    perdu += trop;
    retard = maintenant();
  }
  async function patienter(ms) {
    const depuis = maintenant();
    await attendre(ms);
    if (cachee()) {
      surPause(true);
      while (cachee() && !arret()) await attendre(PAS_MS);
      surPause(false);
      pause += maintenant() - depuis;
      retard = maintenant();
      return;
    }
    noterRetard(maintenant() - depuis - ms);
  }
  // Was this restart read as soon as the board said it?
  const alHeure = (quand) => quand - retard >= APRES_RETARD_MS;
  // Waits for one more restart than n: why it must stop, or null.
  async function attendreSuivant(n) {
    const jusque = temps() + ISSUE_MS;
    while (redemarrages.length <= n) {
      if (arret()) return arret();
      if (temps() >= jusque) return 'calme';
      await patienter(PAS_MS);
    }
    return arret();
  }
  // The Ctrl-C left are read by the prompt: the next action must not get them.
  async function calmer() {
    for (const depuis = maintenant(); maintenant() - depuis < ISSUE_MS;) {
      if (maintenant() - dernier >= CALME_MS) return;
      await attendre(PAS_MS);
    }
  }
  async function essayerMateriel() {
    for (;;) {
      if (arret()) return arret();
      if (temps() >= limite) return 'echec';
      if (!cachee()) await carte.ecrireSerie(CTRL_C);
      await patienter(ESPACEMENT_MS);
    }
  }
  async function essayer() {
    if (materiel) return essayerMateriel();
    const redemarrable = await saitRedemarrer(carte);
    let tour = null;
    let vus = redemarrages.length;
    let plein = false; // a burst is in the buffer of the port
    let tentee = false; // one left
    for (let n = 0; ;) {
      const raison = await attendreSuivant(vus);
      if (raison) return raison;
      vus = redemarrages.length;
      let depart = redemarrages.at(-1);
      const avant = redemarrages.at(-2);
      if (avant !== undefined && alHeure(avant) && alHeure(depart)) tour = depart - avant;
      if (temps() >= limite) return tentee ? 'echec' : 'ralentie';
      if (plein) {
        if (!redemarrable) return 'bloquee';
        // Just after a restart, or not at all: the next one will do.
        const frais = alHeure(depart) && dernier === depart && maintenant() - depart <= FRAIS_MS;
        if (!frais || cachee()) continue;
        redemarrages = [];
        try {
          await carte.redemarrer();
        } catch (err) {
          if (!carte.etat.connectee) throw err;
          return 'bloquee';
        }
        plein = false;
        const suite = await attendreSuivant(0);
        if (suite) return suite;
        vus = redemarrages.length;
        depart = redemarrages.at(-1);
      }
      if (tour === null || !alHeure(depart)) continue;
      const cible = depart + tour - AVANCES_MS[n % AVANCES_MS.length];
      n += 1;
      if (cible > maintenant()) await patienter(cible - maintenant());
      if (arret()) return arret();
      // Late, it would fill the port for nothing.
      if (!alHeure(depart) || maintenant() - cible > RETARD_MS || cachee()) continue;
      const envoi = maintenant();
      plein = true;
      tentee = true;
      await carte.ecrireSerie(SALVE);
      // The page read nothing meanwhile: what comes next may be old.
      noterRetard(maintenant() - envoi);
    }
  }
  const desabonner = ecouter(
    carte,
    maintenant,
    ({ type, quand }) => {
      if (type === 'invite') invite = true;
      else redemarrages.push(quand);
    },
    (quand) => {
      dernier = quand;
    },
  );
  try {
    const resultat = await essayer();
    if (resultat === 'libre') await calmer();
    return resultat;
  } catch (err) {
    if (!carte.etat.connectee) return 'perdue';
    throw err;
  } finally {
    desabonner();
  }
}

// The REPL of the package, for a board that may restart in a loop: before
// anything else it is taken back, and the action goes on. session.etat.reprise:
// null, or { cle, etat }: the attempt, which may end after the next one started,
// and 'encours', 'suspendue' (hidden page) or 'annulee' (asked by the student).
// An error ends the action when the board could not be taken back; but after a second failure, interrompre()
// says "no answer", as for a board without MicroPython: the package then offers
// to install it (dependancesEssai tells why).
export function avecReprise(repl, { carte, session, surveillance, reprendre: agir = reprendre }) {
  let renonce = null; // the action that could not take the board back
  // One REPL per connection, and the connection resets the core (DAPLink): the
  // first time the board does not answer, the flag of the core tells that reset,
  // not a loop. Forgotten at once, rather than read again one turn later
  // (TOUR_MATERIEL_MS): 3 s more to find the prompt of a board whose main.py runs
  // (trial of issue 285). A flash before it (install) resets the core too.
  let resetConnexion = true;
  async function liberer() {
    const { jeton, repl: celui } = session;
    const cle = Symbol('reprise');
    const enCours = () =>
      session.etat.reprise?.cle === cle && session.etat.reprise.etat !== 'annulee';
    session.retenir({ reprise: { cle, etat: 'encours' } });
    let resultat;
    try {
      resultat = await agir({
        carte,
        materiel: session.etat.boucle === BOUCLE_MATERIELLE,
        continuer: () => enCours() && session.jeton === jeton && session.repl === celui,
        surPause(oui) {
          if (enCours()) session.retenir({ reprise: { cle, etat: oui ? 'suspendue' : 'encours' } });
        },
      });
    } finally {
      if (session.etat.reprise?.cle === cle) session.retenir({ reprise: null });
    }
    if (resultat === 'annulee') throw new ErreurLecteur(TEXTES.repriseAnnulee);
    // Not failures that lead to the install.
    if (resultat === 'ralentie') throw new ErreurLecteur(TEXTES.repriseRalentie);
    if (resultat === 'bloquee') throw new ErreurLecteur(TEXTES.repriseDaplink);
    if (resultat === 'echec') {
      const { repriseRatee: deja, saisie } = session.etat;
      session.retenir({ repriseRatee: true });
      // The console never installs, and starts no run of its own.
      if (!deja || saisie === 'ouverture') throw new ErreurLecteur(TEXTES.repriseEchec);
      renonce = jeton;
      return false;
    }
    if (resultat === 'perdue') return false;
    finirBoucle(session, { programmeLance: true });
    return true;
  }
  async function avec(action, { resetAncien = false } = {}) {
    if (!session.etat.boucle) {
      if (await action()) return true;
      if (!(await surveillance.confirmer({ resetAncien }))) return false;
    }
    // MicroPython may just have been installed, and its prompt be on its way.
    // The console keeps the run of before: each line is another attempt.
    if (renonce === session.jeton && session.etat.saisie !== 'ouverture') return action();
    return (await liberer()) && action();
  }
  return {
    ...repl,
    // Only the first Ctrl-C of the REPL, just after the connection (the search for
    // MicroPython): Arrêter must tell a loop at once.
    interrompre: () => {
      const resetAncien = resetConnexion;
      resetConnexion = false;
      return avec(repl.interrompre, { resetAncien });
    },
    async arreter() {
      if (await avec(repl.arreter)) return true;
      // "Press Reset" would be of no use.
      if (session.etat.boucle) throw new ErreurLecteur(TEXTES.repriseEchec);
      return false;
    },
  };
}
