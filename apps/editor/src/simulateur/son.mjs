// The sound of the buzzer in the page: its notes (lireNotes() of memoire.mjs) on an oscillator
// of Web Audio. Muted until the pupil asks for it: before, no AudioContext exists.
// A hidden tab goes on playing, as music does. What is late is dropped, never played
// afterwards: a note is heard at its time or not at all.

const AUDIBLE_HZ = [20, 20_000];
export const audible = (hz) => hz >= AUDIBLE_HZ[0] && hz <= AUDIBLE_HZ[1];

// Between the time of a note on the board and its sound, always the same, so that the time that
// a note takes to reach a busy page does not change the rhythm.
export const DELAI_MS = 50;
// A square wave sounds loud.
const VOLUME = 0.1;
// Time constant of the start and of the end of a note, against clicks: about 5 ms in all.
const PENTE_S = 0.001;

// The clock of the context goes by blocks, and not quite at the speed of that of the page. Its
// advance is the largest one seen, less this much each second; seen this much smaller (s), the
// sound has been interrupted.
const DERIVE = 0.0005;
const COUPURE_S = 0.03;

// The sound of a context, one oscillator that never stops. horloge(): the time of the page, ms.
function creerSortie(contexte, horloge) {
  const oscillateur = contexte.createOscillator();
  const gain = contexte.createGain();
  oscillateur.type = 'square';
  gain.gain.value = 0;
  oscillateur.connect(gain).connect(contexte.destination);
  oscillateur.start();

  let avance = null; // of the clock of the context, in s
  let vueA = 0;
  // Reads the clocks, once for the notes played together: that of the context may move
  // meanwhile. Gives its time.
  function regarder() {
    const { currentTime } = contexte;
    const maintenant = horloge() / 1000;
    const vue = currentTime - maintenant;
    const prevue = avance === null ? -Infinity : avance - DERIVE * (maintenant - vueA);
    avance = vue > prevue || vue < prevue - COUPURE_S ? vue : prevue;
    vueA = maintenant;
    return currentTime;
  }
  // The time of the context for the time t of the page.
  const heure = (t) => (t + DELAI_MS) / 1000 + avance;

  // From the time t of the context, in place of what was planned after it.
  function changer(t, volume, hz) {
    gain.gain.cancelScheduledValues(t);
    if (hz) {
      oscillateur.frequency.cancelScheduledValues(t);
      oscillateur.frequency.setValueAtTime(hz, t);
    }
    gain.gain.setTargetAtTime(volume, t, PENTE_S);
  }

  return {
    // notes: in their order.
    jouer(notes) {
      const maintenant = regarder();
      const prevues = notes.map(({ debut, hz, fin }) => ({ debut: heure(debut), hz, fin }));
      // Of those whose time has come, the last one only.
      const premiere = prevues.findLastIndex(({ debut }) => debut <= maintenant);
      for (const { debut, hz, fin } of prevues.slice(Math.max(0, premiere))) {
        const t = Math.max(debut, maintenant);
        const arret = fin === Infinity ? Infinity : heure(fin);
        if (!audible(hz) || arret <= t) {
          changer(t, 0);
          continue;
        }
        changer(t, VOLUME, hz);
        if (arret < Infinity) gain.gain.setTargetAtTime(0, arret, PENTE_S);
      }
    },
    taire: () => changer(contexte.currentTime, 0),
  };
}

// creerContexte(): a new AudioContext. horloge: that of the page (horlogeCommune).
export function creerSon({ creerContexte, horloge }) {
  let contexte = null; // null: muted
  let sortie = null; // null until the context has run
  let tourne = false; // the context runs
  let derniere = null; // the last note, which may still sound

  function surEtat() {
    if ((contexte.state === 'running') === tourne) return;
    tourne = !tourne;
    if (!tourne) return;
    sortie ??= creerSortie(contexte, horloge);
    // What was planned before the browser suspended it is late.
    sortie.taire();
    if (derniere) sortie.jouer([derniere]);
  }

  return {
    get actif() {
      return contexte !== null;
    },
    // From a click only: a browser gives no sound without one. The note that sounds is heard.
    activer() {
      if (contexte) return;
      contexte = creerContexte();
      contexte.addEventListener('statechange', surEtat);
      contexte.resume().catch(() => {});
      surEtat();
    },
    // At once. The next activer() makes a new context.
    couper() {
      if (!contexte) return;
      contexte.removeEventListener('statechange', surEtat);
      sortie?.taire();
      contexte.close().catch(() => {});
      contexte = sortie = null;
      tourne = false;
    },
    // The new notes of the board, whether they are heard or not.
    jouer(notes) {
      if (notes.length === 0) return;
      derniere = notes.at(-1);
      if (tourne) sortie.jouer(notes);
    },
    // The program is stopped: silence at once, of what is planned too.
    arreter() {
      derniere = null;
      sortie?.taire();
    },
  };
}
