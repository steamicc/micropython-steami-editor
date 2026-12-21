// The simulated board: its clock, its pins, its timers and the chips of its buses.
// Neither MicroPython nor the shared buffer is known here: memoire is the side of the
// engine (coteMoteur), and the caller runs the callbacks that suivant() asks for.
import { brocheMcu } from './broches.mjs';
import { creerBme280 } from './puces/bme280.mjs';
import { creerBq27441 } from './puces/bq27441.mjs';
import { creerConsommation } from './puces/consommation.mjs';
import { creerBus } from './puces/bus.mjs';
import { creerIsm330dl } from './puces/ism330dl.mjs';
import { creerLis2mdl } from './puces/lis2mdl.mjs';
import { creerMcp23009e } from './puces/mcp23009e.mjs';
import { creerMicro } from './puces/micro.mjs';
import { creerMouvement } from './puces/mouvement.mjs';
import { creerVl53l1x, DISTANCE_MAX } from './puces/vl53l1x.mjs';

// machine.Pin
const SORTIE = 1;
const SORTIE_DRAIN_OUVERT = 17;
const ANALOGIQUE = 3;
const TIRAGE_HAUT = 1;

// The pins that the firmware configures at the start (switch_init0() and led_init() of
// ports/stm32): the others are analog.
const DEPART = {
  A7: { mode: 0, tirage: TIRAGE_HAUT },
  C10: { mode: SORTIE },
  C11: { mode: SORTIE },
  C12: { mode: SORTIE },
};

const LEDS = { C12: 1, C11: 2, C10: 4 };
// A, B and MENU pull a pin of the MCU down, the D-pad a pin of its expander.
const BROCHES_BOUTONS = { A: 'A7', B: 'A8', MENU: 'A0' };
const CROIX = { UP: 7, DOWN: 5, LEFT: 6, RIGHT: 4 };
// 4.7 kOhm to 3.3 V on the four lines (R36 to R39, schematic FP9 of the V1c).
const TIRAGES_CROIX = 0xf0;
const RESET_CROIX = 'B1';
const INT_CROIX = 'B0';

// machine.Pin.IRQ_RISING and IRQ_FALLING, as python/machine.py gives them.
const MONTANT = 1;
const DESCENDANT = 2;

// The levels stay those of the event during this time of a callback, which reads them to
// know what has happened; then they change again, for a callback that waits for it.
const NIVEAUX_FIGES_MS = 50;
// A callback looks at the buttons this often while it waits.
const PAS_RAPPEL_MS = 10;

// Late timers are caught up one call at a time, but for this long only: a callback
// slower than its period leaves time to the program, as the full queue of the board does.
const RATTRAPAGE_MS = 50;

export function creerCarte({ memoire, horloge }) {
  const origine = horloge();
  const tenus = memoire.demarrer();
  const reel = () => horloge() - origine;

  // --- Clock ---------------------------------------------------------------------
  // While a callback runs, the time is the one of its event, and goes on from there:
  // the program sees when the event took place, not when the simulator told it.
  // It never goes back: an event older than what the program has read takes that time.
  let rappel = null; // { evenement, debut }
  let lu = 0; // the last time that the program has read
  const instant = () => (rappel ? rappel.evenement + (reel() - rappel.debut) : reel());
  const temps = () => (lu = instant());

  // --- Pins ----------------------------------------------------------------------
  const broches = [];
  const numeros = new Map();
  // What is wired to an input: its level, whatever the pull-up says.
  const branches = new Map([
    ...Object.entries(BROCHES_BOUTONS).map(([nom, mcu]) => [mcu, tenus.includes(nom) ? 0 : 1]),
    [INT_CROIX, 1],
  ]);
  // Callbacks of the pins: by interrupt line, which the pins of the same rank share.
  const lignes = new Map(); // line -> { broche, fronts }
  const attentes = new Map(); // line -> time of the event, its callback not run yet

  function niveau(broche) {
    if (broche.mode === SORTIE) return broche.sortie;
    if (broche.mode === SORTIE_DRAIN_OUVERT && !broche.sortie) return 0;
    return branches.get(broche.nom) ?? (broche.tirage === TIRAGE_HAUT ? 1 : 0);
  }
  const ligneDe = (broche) => Number(broche.nom.slice(1));

  function brocheNommee(mcu) {
    if (!numeros.has(mcu)) {
      numeros.set(mcu, broches.length);
      broches.push({ nom: mcu, mode: ANALOGIQUE, tirage: 0, sortie: 0, ...DEPART[mcu] });
    }
    return broches[numeros.get(mcu)];
  }

  let bitsLed = 0; // the LED, as memoire.allumer() takes it
  function varier(broche, changer, evenement = instant()) {
    const avant = niveau(broche);
    changer();
    const apres = niveau(broche);
    if (apres === avant) return;
    const ligne = ligneDe(broche);
    const rappelLigne = broche.mode === ANALOGIQUE ? null : lignes.get(ligne);
    if (rappelLigne?.broche === broche && rappelLigne.fronts & (apres ? MONTANT : DESCENDANT)) {
      // One flag a line, as on the board: a second event before the callback is lost.
      if (!attentes.has(ligne)) attentes.set(ligne, evenement);
    }
    if (broche.nom === RESET_CROIX) croix.reset(apres);
    if (LEDS[broche.nom]) {
      bitsLed = broches.reduce((bits, b) => bits | (niveau(b) ? (LEDS[b.nom] ?? 0) : 0), 0);
      memoire.allumer(bitsLed);
    }
  }

  const brancher = (mcu, valeur, evenement) =>
    varier(brocheNommee(mcu), () => branches.set(mcu, valeur), evenement);

  // --- Buttons -------------------------------------------------------------------
  let evenementCroix; // of the change being applied to the expander
  const croix = creerMcp23009e({
    surInt: (valeur) => brancher(INT_CROIX, valeur, evenementCroix),
    tirages: TIRAGES_CROIX,
  });
  // It answers until the program holds its reset pin down.
  croix.reset(1);
  for (const nom of tenus) if (nom in CROIX) croix.appuyer(CROIX[nom], true);

  function appliquer({ bouton, appuye, temps: t }) {
    const evenement = t - origine;
    evenements++;
    if (bouton in BROCHES_BOUTONS) {
      brancher(BROCHES_BOUTONS[bouton], appuye ? 0 : 1, evenement);
    } else {
      evenementCroix = evenement;
      croix.appuyer(CROIX[bouton], appuye);
      evenementCroix = undefined;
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
  let evenements = 0; // callbacks and changes of the buttons up to now
  let debutSerie = null; // of the calls of suivant() that follow one another

  function commencer(numero, evenement) {
    rappel = { evenement: Math.max(evenement, lu), debut: reel() };
    evenements++;
    return numero;
  }

  // The levels follow the buttons, but no callback can run now: it will.
  function suivreBoutons() {
    if (rappel && reel() - rappel.debut < NIVEAUX_FIGES_MS) return;
    const avant = origine + instant();
    const maintenant = origine + reel();
    for (let c; (c = memoire.changement(avant, maintenant));) appliquer(c);
  }

  const reglage = (nom) => memoire.reglage(nom);
  // The buzzer: its frequency, until sonJusqua (ms of reel()).
  let frequence = 0;
  let sonJusqua = 0;
  // Its tones, for the microphone that hears them: [{ debut, fin, hz }], the last ones.
  const sons = [];
  const SONS_GARDES = 32;
  const consommation = creerConsommation({
    leds: () => bitsLed,
    sonne: () => frequence > 0 && reel() < sonJusqua,
  });
  const temperature = () => reglage('temperature');
  // One motion for the two chips that measure it.
  const mouvement = creerMouvement({ reglage, maintenant: () => origine + reel() });
  const internes = creerBus({
    0x20: croix,
    0x76: creerBme280(reglage),
    0x6b: creerIsm330dl({ mesurer: mouvement.mesurer, temperature }),
    0x1e: creerLis2mdl({ champ: mouvement.champ, temperature }),
    0x29: creerVl53l1x({
      // The end of the cursor: nothing in front of the board.
      distance: () => (reglage('distance') >= DISTANCE_MAX ? Infinity : reglage('distance')),
      maintenant: () => origine + reel(),
    }),
    0x55: creerBq27441({
      etat: () => ({
        charge: reglage('batterie'),
        enCharge: reglage('enCharge') > 0,
        temperature: temperature(),
        consommation: consommation.courant(),
      }),
    }),
  });
  const externes = creerBus();
  const micro = creerMicro({
    reglage,
    // The time of the buttons is that of the page: the one of the board from it.
    claquement: () => reglage('claquement') - origine,
    sons: () => sons,
  });

  return {
    reel,
    temps, // for the program only
    // Rows of the screen, from the driver: to the page, and to what the board draws.
    afficher(octets, y) {
      consommation.afficher(octets, y);
      memoire.montrer(octets, y);
    },
    // tone() and no_tone() of the buzzer (scripts/simulateur.mjs): duree 0, until the next.
    son(hz, duree) {
      const maintenant = reel();
      const dernier = sons.at(-1);
      if (dernier) dernier.fin = Math.min(dernier.fin, maintenant);
      frequence = hz;
      sonJusqua = hz > 0 ? (duree > 0 ? maintenant + duree : Infinity) : 0;
      if (hz > 0) sons.push({ debut: maintenant, fin: sonJusqua, hz });
      if (sons.length > SONS_GARDES) sons.shift();
    },
    micro,
    evenements: () => evenements,
    bus: { I2CINT: internes, I2CEXT: externes },

    // The number of a pin, -1 for an unknown name. The same pin has the same number.
    broche(nom) {
      const mcu = brocheMcu(nom);
      if (mcu === null) return -1;
      brocheNommee(mcu);
      return numeros.get(mcu);
    },
    nomBroche: (numero) => broches[numero].nom,
    configurer(numero, mode, tirage) {
      varier(broches[numero], () => Object.assign(broches[numero], { mode, tirage }));
    },
    ecrireBroche(numero, valeur) {
      varier(broches[numero], () => (broches[numero].sortie = valeur ? 1 : 0));
    },
    // The digital input of an analog pin is off.
    lireBroche: (numero) => (broches[numero].mode === ANALOGIQUE ? 0 : niveau(broches[numero])),
    modeBroche: (numero) => broches[numero].mode,
    tirageBroche: (numero) => broches[numero].tirage,

    // Asks for the callback of a pin: suivant() gives its interrupt line, 0 to 15, which
    // this returns. fronts: 1 rising, 2 falling, 3 both, 0 none. -1 - n: the line is
    // taken by the pin n.
    ecouter(numero, fronts) {
      const broche = broches[numero];
      const ligne = ligneDe(broche);
      const prise = lignes.get(ligne);
      if (prise && prise.broche !== broche) return -1 - broches.indexOf(prise.broche);
      attentes.delete(ligne);
      if (fronts) lignes.set(ligne, { broche, fronts });
      else lignes.delete(ligne);
      return ligne;
    },

    // numero: chosen by the caller, from 16 on.
    armer(numero, periode, unique) {
      minuteries.set(numero, { echeance: instant() + periode, periode, unique });
    },
    desarmer: (numero) => minuteries.delete(numero),

    masquer(valeur) {
      const avant = masque;
      masque = valeur;
      return avant;
    },

    // What has happened up to now, one event at a time in the order of time: the number
    // of the callback to run, then fini(), then suivant() again until it gives -1. Never a
    // callback while another one runs or with the interrupts disabled.
    suivant() {
      if (rappel || masque) {
        suivreBoutons();
        return -1;
      }
      const maintenant = reel();
      debutSerie ??= maintenant;
      const m = prochaineMinuterie();
      const limite = Math.min(maintenant, m?.echeance ?? Infinity);
      for (;;) {
        for (const [ligne, evenement] of attentes) {
          attentes.delete(ligne);
          return commencer(ligne, evenement);
        }
        const changement = memoire.changement(origine + limite, origine + maintenant);
        if (!changement) break;
        appliquer(changement);
      }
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
      if (rappel) {
        memoire.attendre(Math.min(reste, PAS_RAPPEL_MS), false);
        return true;
      }
      const m = masque ? null : prochaineMinuterie();
      const duree = Math.min(fin, m?.echeance ?? Infinity) - reel();
      if (duree > 0) memoire.attendre(duree);
      return true;
    },
  };
}
