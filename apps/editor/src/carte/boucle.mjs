// A main.py that ends with sys.exit() (or raise SystemExit, machine.soft_reset())
// makes MicroPython restart, and run it again, for ever (boardctrl_run_main_py in
// boardctrl.c): the prompt never comes. This file tells such a board, and takes it
// back.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { TEXTES } from '../textes/fr.mjs';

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

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));
const horloge = () => performance.now();

// Follows the board as long as the page lives, and keeps session.etat.boucle:
// true while its program restarts in a loop.
export function surveillerBoucle({ carte, session, attendre = dormir, maintenant = horloge }) {
  let vus = [];
  ecouter(carte, maintenant, ({ type, quand }) => {
    if (type === 'invite') {
      vus = [];
      if (session.etat.boucle) session.retenir({ boucle: false });
      return;
    }
    // Essayer runs its program in the raw REPL, which never runs main.py.
    if (session.etat.etape === 'programme' && !session.etat.tache) return;
    vus = [...vus, quand].filter((t) => quand - t <= FENETRE_MS).slice(-NOMBRE);
    if (vus.length < NOMBRE || session.etat.boucle) return;
    const { saisie } = session.etat;
    session.retenir({
      boucle: true,
      programmeLance: true,
      saisie: ['ouverture', 'ecriture'].includes(saisie) ? saisie : null,
    });
  });
  return {
    // Is it a loop, when the board did not answer? Waits for the next restarts if
    // there was one just before.
    async confirmer() {
      while (!session.etat.boucle && vus.length && maintenant() - vus.at(-1) < RYTHME_MS) {
        await attendre(20);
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

// Takes back a board whose program restarts in a loop, without changing its files:
// 'libre' (at its prompt), 'calme' (it does not restart any more), 'echec' (limit
// reached), 'annulee' (continuer() says no) or 'perdue' (board unplugged).
export async function reprendre({
  carte,
  continuer = () => true,
  attendre = dormir,
  maintenant = horloge,
  limite = LIMITE_REPRISE_MS,
}) {
  const fin = maintenant() + limite;
  let redemarrages = [];
  let invite = false;
  let dernier = maintenant();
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
  const arret = () =>
    !carte.etat.connectee ? 'perdue' : !continuer() ? 'annulee' : invite ? 'libre' : null;
  // Waits for n restarts: why it must stop, or null.
  async function attendreRedemarrages(n, delai) {
    const jusque = maintenant() + delai;
    while (redemarrages.length < n) {
      if (arret()) return arret();
      if (maintenant() >= jusque) return 'calme';
      await attendre(PAS_MS);
    }
    return arret();
  }
  // The Ctrl-C left are read by the prompt: the next action must not get them.
  async function calmer() {
    for (const debut = maintenant(); maintenant() - debut < ISSUE_MS;) {
      if (maintenant() - dernier >= CALME_MS) return;
      await attendre(PAS_MS);
    }
  }
  async function essayer() {
    let raison = await attendreRedemarrages(2, ISSUE_MS);
    if (raison) return raison;
    let tour = redemarrages[1] - redemarrages[0];
    for (let n = 0; ; n++) {
      if (maintenant() >= fin) return 'echec';
      if (n > 0) {
        // Just after a restart: the files were synced, and main.py does not run yet.
        redemarrages = [];
        try {
          await carte.redemarrer();
        } catch {
          // Refused (old DAPLink): the next burst may still do.
        }
        raison = await attendreRedemarrages(1, ISSUE_MS);
        if (raison) return raison;
      }
      const depart = redemarrages.at(-1);
      const reste = depart + tour - AVANCES_MS[n % AVANCES_MS.length] - maintenant();
      if (reste > 0) await attendre(reste);
      if (arret()) return arret();
      const avant = redemarrages.length;
      await carte.ecrireSerie(SALVE);
      raison = await attendreRedemarrages(avant + 1, ISSUE_MS);
      if (raison) return raison;
      tour = redemarrages[avant] - depart;
    }
  }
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
// 'encours', 'annulee' (asked by the student) or null. An error ends the action
// when the board could not be taken back; but after a second failure, interrompre()
// says "no answer", as for a board without MicroPython: the package then offers
// to install it (dependancesEssai tells why).
export function avecReprise(repl, { carte, session, surveillance, reprendre: agir = reprendre }) {
  let renonce = null; // the action that could not take the board back
  async function liberer() {
    const { jeton, repl: celui } = session;
    session.retenir({ reprise: 'encours' });
    let resultat;
    try {
      resultat = await agir({
        carte,
        continuer: () =>
          session.etat.reprise === 'encours' && session.jeton === jeton && session.repl === celui,
      });
    } finally {
      session.retenir({ reprise: null });
    }
    if (resultat === 'annulee') throw new ErreurLecteur(TEXTES.repriseAnnulee);
    if (resultat === 'echec') {
      renonce = jeton;
      const deja = session.etat.repriseRatee;
      session.retenir({ repriseRatee: true });
      if (!deja) throw new ErreurLecteur(TEXTES.repriseEchec);
      return false;
    }
    if (resultat === 'perdue') return false;
    session.retenir({ boucle: false, repriseRatee: false, programmeLance: true });
    return true;
  }
  async function avec(action) {
    if (!session.etat.boucle) {
      if (await action()) return true;
      if (!(await surveillance.confirmer())) return false;
    }
    // MicroPython may just have been installed, and its prompt be on its way.
    if (renonce === session.jeton) return action();
    return (await liberer()) && action();
  }
  return {
    ...repl,
    interrompre: () => avec(repl.interrompre),
    async arreter() {
      if (await avec(repl.arreter)) return true;
      // "Press Reset" would be of no use.
      if (session.etat.boucle) throw new ErreurLecteur(TEXTES.repriseEchec);
      return false;
    },
  };
}
