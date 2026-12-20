// The simulated board: its clock, its pins, its timers and the chips of its buses.
// Neither MicroPython nor the shared buffer is known here: memoire is the side of the
// engine (coteMoteur), and the caller runs the callbacks that suivant() asks for.
import { brocheMcu } from './broches.mjs';
import { creerBme280 } from './puces/bme280.mjs';
import { creerBus } from './puces/bus.mjs';

// machine.Pin
const SORTIE = 1;
const SORTIE_DRAIN_OUVERT = 17;
const TIRAGE_HAUT = 1;

const LEDS = { C12: 1, C11: 2, C10: 4 };

// Late timers are caught up one call at a time, but for this long only: a callback
// slower than its period leaves time to the program, as the full queue of the board does.
const RATTRAPAGE_MS = 50;

export function creerCarte({ memoire, horloge }) {
  const origine = horloge();
  const reel = () => horloge() - origine;

  // --- Clock ---------------------------------------------------------------------
  // While a callback runs, the time is the one of its event, and goes on from there:
  // the program sees when the event took place, not when the simulator told it.
  let rappel = null; // { evenement, debut }
  const temps = () => (rappel ? rappel.evenement + (reel() - rappel.debut) : reel());

  // --- Pins ----------------------------------------------------------------------
  const broches = [];
  const numeros = new Map();

  function niveau(broche) {
    if (broche.mode === SORTIE) return broche.sortie;
    if (broche.mode === SORTIE_DRAIN_OUVERT && !broche.sortie) return 0;
    return broche.tirage === TIRAGE_HAUT ? 1 : 0;
  }
  function varier(broche, changer) {
    const avant = niveau(broche);
    changer();
    const apres = niveau(broche);
    if (apres === avant) return;
    if (LEDS[broche.nom]) {
      memoire.allumer(broches.reduce((bits, b) => bits | (niveau(b) ? (LEDS[b.nom] ?? 0) : 0), 0));
    }
  }

  // --- Timers --------------------------------------------------------------------
  const minuteries = new Map(); // number -> { echeance, periode, unique }

  function prochaineMinuterie() {
    let premiere = null;
    for (const [numero, m] of minuteries) {
      if (premiere === null || m.echeance < premiere.echeance) premiere = { numero, ...m };
    }
    return premiere;
  }

  // --- Callbacks -----------------------------------------------------------------
  let masque = false; // interrupts disabled
  let debutSerie = null; // of the calls of suivant() that follow one another

  function commencer(numero, evenement) {
    rappel = { evenement, debut: reel() };
    return numero;
  }

  const internes = creerBus({ 0x76: creerBme280((nom) => memoire.reglage(nom)) });
  const externes = creerBus();

  return {
    reel,
    temps,
    bus: { I2CINT: internes, I2CEXT: externes },

    // The number of a pin, -1 for an unknown name. The same pin has the same number.
    broche(nom) {
      const mcu = brocheMcu(nom);
      if (mcu === null) return -1;
      if (!numeros.has(mcu)) {
        numeros.set(mcu, broches.length);
        broches.push({ nom: mcu, mode: 0, tirage: 0, sortie: 0 });
      }
      return numeros.get(mcu);
    },
    nomBroche: (numero) => broches[numero].nom,
    configurer(numero, mode, tirage) {
      varier(broches[numero], () => Object.assign(broches[numero], { mode, tirage }));
    },
    ecrireBroche(numero, valeur) {
      varier(broches[numero], () => (broches[numero].sortie = valeur ? 1 : 0));
    },
    lireBroche: (numero) => niveau(broches[numero]),

    // numero: chosen by the caller.
    armer(numero, periode, unique) {
      minuteries.set(numero, { echeance: temps() + periode, periode, unique });
    },
    desarmer: (numero) => minuteries.delete(numero),

    masquer(valeur) {
      const avant = masque;
      masque = valeur;
      return avant;
    },

    // What has happened up to now: the number of the timer whose callback is to be run,
    // then fini(), then suivant() again until it gives -1. Never a callback while
    // another one runs or with the interrupts disabled.
    suivant() {
      if (rappel || masque) return -1;
      const maintenant = reel();
      debutSerie ??= maintenant;
      const m = prochaineMinuterie();
      const enRetard = maintenant - debutSerie > RATTRAPAGE_MS;
      if (enRetard) {
        for (const autre of minuteries.values()) {
          autre.echeance = Math.max(autre.echeance, maintenant);
        }
      }
      if (!m || m.echeance > maintenant || enRetard) {
        debutSerie = null;
        return -1;
      }
      if (m.unique) minuteries.delete(m.numero);
      else minuteries.get(m.numero).echeance += m.periode;
      return commencer(m.numero, m.echeance);
    },
    fini() {
      rappel = null;
    },

    // Waits until `fin` (reel()) at most, less when there may be something to do.
    // False: it is over.
    dormir(fin, avantAttente) {
      const reste = fin - reel();
      if (reste <= 0) return false;
      avantAttente();
      const m = rappel || masque ? null : prochaineMinuterie();
      const duree = Math.min(fin, m?.echeance ?? Infinity) - reel();
      if (duree > 0) memoire.attendre(duree);
      return true;
    },
  };
}
