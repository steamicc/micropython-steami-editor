// The simulated board: its clock, its pins, its timers and the chips of its buses.
// Neither MicroPython nor the shared buffer is known here: memoire is the side of the
// engine (coteMoteur), and the caller runs the callbacks that suivant() asks for.
import {
  A_LA_MASSE,
  ANALOGIQUES,
  BORD,
  CANAUX_ADC,
  CANAUX_PWM,
  PADS,
  bordDe,
  brocheMcu,
} from './broches.mjs';
import { SANS_PAGE } from './courrier.mjs';
import { creerBme280 } from './puces/bme280.mjs';
import { creerBle } from './puces/ble.mjs';
import { creerBq27441 } from './puces/bq27441.mjs';
import { creerConsommation } from './puces/consommation.mjs';
import { creerBus } from './puces/bus.mjs';
import { creerDaplink } from './puces/daplink.mjs';
import { creerExternes } from './puces/externes.mjs';
import { creerIsm330dl } from './puces/ism330dl.mjs';
import { creerLigne } from './puces/ligneJacdac.mjs';
import { creerLis2mdl } from './puces/lis2mdl.mjs';
import { creerMcp23009e } from './puces/mcp23009e.mjs';
import { creerMicro } from './puces/micro.mjs';
import { creerMouvement } from './puces/mouvement.mjs';
import { creerVl53l1x, DISTANCE_MAX } from './puces/vl53l1x.mjs';
import { audible } from './son.mjs';
import { coteCarte, creerStockage } from './stockage.mjs';

// machine.Pin
const SORTIE = 1;
const SORTIE_DRAIN_OUVERT = 17;
const ALTERNATIF = 2;
const ANALOGIQUE = 3;
const ENTREE = 0;
const TIRAGE_HAUT = 1;
const TIRAGE_BAS = 2;

// The ADC: 12 bits, from 0 to 3.3 V.
const TENSION_MAX = 3.3;
const PLEINE_ECHELLE = 4095;

// A signal measured on an output holds for this many of its periods after its last edge.
const PERIODES_GARDEES = 3;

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
const BUZZER = brocheMcu('SPEAKER');
// The pin that the programs use to select a chip of SPI2: its NSS, never driven by the firmware.
const SELECTION = brocheMcu('P16');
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

// A note played by a callback starts at the time of its event, for its rhythm, but not
// earlier than this: the page would drop the start of a note older than its delay (son.mjs).
const RETARD_NOTE_MS = 20;

// The number of the callback of the radio, as suivant() gives it (python/bluetooth.py).
const NUMERO_RADIO = 999;
// The events of the radio come at least so far apart while the program does not wait.
const ECART_RADIO_MS = 5;
// The board clock stands still during the stops of the step by step, but the libraries wait after a
// change of a button (20 ms, steami.Buttons) or keep an answer (50 ms, Jacdac): when a button has
// changed during a stop, the clock goes on this much later, so that the next line sees it.
const AVANCE_BOUTON_MS = 60;
// How long a button of the D-pad stays pressed at least, for the program. The library reads the
// expander in three transactions, some 0.3 ms on the board: no finger is that fast. Here the thread
// may be suspended between two of them, and a short tap would come and go unseen.
const APPUI_CROIX_MS = 5;
// The actions of the panel, whose setting is the time when they were asked.
const ACTIONS = new Set(['secousse', 'chute', 'tourner', 'claquement']);

// stockage: the tampon of creerStockage(), kept from one program to the next; a new one by
// default. externes: the Jacdac modules, all of them of the page, etat() of modulesExternes.mjs.
// courrier: the messages to the page (courrier.mjs); the times of an annonce are those of the page.
// sonMuet(): a note that the page does not play, being muted.
// surDeselection(): P16 is not low any more, or was not.
// suiviJacdac: surDepart() and surTrame() of the Jacdac line (puces/ligneJacdac.mjs).
export function creerCarte({
  memoire,
  horloge,
  stockage = creerStockage().tampon,
  externes: modulesDeLaPage = [],
  courrier = SANS_PAGE,
  sonMuet = () => {},
  surDeselection = () => {},
  suiviJacdac = {},
}) {
  // Of reel(), in the time of the page: it advances by what each stop has lasted (figer()).
  let origine = horloge();
  const tenus = memoire.demarrer();
  const reel = () => horloge() - origine;
  let gel = null; // the time of the page of figer()
  // The changes of the buttons up to the last stop, not given yet: { bouton, appuye, evenement
  // (reel()) }. One made during a stop is of the time of that stop.
  const changementsDates = [];
  // The actions of the panel: name -> { brut: as asked, vu: the same in the time of the page as
  // the board sees it, moved by the stops as its clock is }.
  const dates = new Map();
  function dater(action) {
    const brut = memoire.reglage(action);
    let date = dates.get(action);
    if (date?.brut !== brut) dates.set(action, (date = { brut, vu: brut }));
    return date;
  }

  // --- The Jacdac line, USART1: the modules are powered with the board ----------------
  const ligneJacdac = creerLigne({
    maintenant: reel,
    ...suiviJacdac,
    surEcriture: (...recu) => modulesPage.surEcriture(...recu),
    surCommande: (...recu) => modulesPage.surCommande(...recu),
    identifier: (cle) => modulesPage.identifier(cle),
  });
  const modulesPage = creerExternes({ ligne: ligneJacdac, memoire, courrier, maintenant: reel });
  modulesPage.accorder(modulesDeLaPage);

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

  // --- Signals of the pins of the edge connector ----------------------------------
  // Measured on the outputs that the program switches itself (a servo of pyb.Timer): from
  // one rising edge to the next, and the falling edge between them.
  const rangBord = (broche) => BORD.indexOf(bordDe(broche.nom));
  const fronts = new Map(); // broche -> { montee, descente }
  function mesurer(broche, niveauNouveau, t) {
    const rang = rangBord(broche);
    if (rang < 0) return;
    const f = fronts.get(broche) ?? { montee: null, descente: null };
    fronts.set(broche, f);
    if (!niveauNouveau) {
      f.descente = t;
      return;
    }
    if (f.montee !== null && f.descente > f.montee && t > f.montee) {
      const periode = t - f.montee;
      const jusqua = origine + t + PERIODES_GARDEES * periode;
      memoire.signal(rang, 1000 / periode, (f.descente - f.montee) / periode, jusqua);
    }
    f.montee = t;
  }

  let bitsLed = 0; // the LED, as memoire.allumer() takes it
  // The time of a callback that drives a pin is that of its event, as on the board,
  // whose interrupts take a few microseconds: the simulator takes longer.
  const instantFront = () => (rappel ? rappel.evenement : instant());

  function varier(broche, changer, evenement) {
    const avant = niveau(broche);
    changer();
    // An output that starts low keeps the level of the analog pin: told whatever the level.
    if (broche.nom === SELECTION && !selectionne()) surDeselection();
    const apres = niveau(broche);
    if (apres === avant) return;
    if (broche.mode === SORTIE || broche.mode === SORTIE_DRAIN_OUVERT) {
      mesurer(broche, apres, evenement ?? instantFront());
    }
    evenement ??= instant();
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

  // Whether P16 is pulled low: by the program or by a wire to GND. Left alone, it floats.
  function selectionne() {
    const broche = brocheNommee(SELECTION);
    if (broche.mode === SORTIE) return !broche.sortie;
    if (broche.mode === SORTIE_DRAIN_OUVERT && !broche.sortie) return true;
    return branches.get(SELECTION) === 0 || broche.tirage === TIRAGE_BAS;
  }

  // valeur null: nothing is wired any more.
  const brancher = (mcu, valeur, evenement) =>
    varier(
      brocheNommee(mcu),
      () => (valeur === null ? branches.delete(mcu) : branches.set(mcu, valeur)),
      evenement,
    );

  // --- Buttons -------------------------------------------------------------------
  let evenementCroix; // of the change being applied to the expander
  const croix = creerMcp23009e({
    surInt: (valeur) => brancher(INT_CROIX, valeur, evenementCroix),
    tirages: TIRAGES_CROIX,
  });
  // It answers until the program holds its reset pin down.
  croix.reset(1);
  for (const nom of tenus) if (nom in CROIX) croix.appuyer(CROIX[nom], true);

  // The changes of the D-pad held back by APPUI_CROIX_MS, in order, up to the time croixLibre.
  const croixRetenus = [];
  let croixLibre = -Infinity; // reel()
  function changerCroix({ bouton, appuye, evenement }) {
    evenements++;
    if (appuye) croixLibre = reel() + APPUI_CROIX_MS;
    evenementCroix = evenement;
    croix.appuyer(CROIX[bouton], appuye);
    evenementCroix = undefined;
  }
  function suivreCroix() {
    while (croixRetenus.length > 0 && reel() >= croixLibre) changerCroix(croixRetenus.shift());
  }

  // The wires to GND of the panel, on the pins of the edge connector and on the pads: read
  // when the program looks at the board. Only their changes act.
  const masses = new Map(); // name -> wired or not
  function suivreMasses() {
    for (const nom of [...A_LA_MASSE, ...Object.keys(PADS)]) {
      const relie = memoire.reglage(`masse${nom}`) > 0;
      if (relie === (masses.get(nom) ?? false)) continue;
      masses.set(nom, relie);
      if (nom in PADS) croix.appuyer(PADS[nom], relie);
      else brancher(brocheMcu(nom), relie ? 0 : null);
    }
  }

  // The next change of a button, not later than avant, both in reel(); null without one.
  function changement(avant, maintenant) {
    if (changementsDates.length > 0) {
      return changementsDates[0].evenement <= avant ? changementsDates.shift() : null;
    }
    const c = memoire.changement(origine + avant, origine + maintenant);
    return c && { ...c, evenement: c.temps - origine };
  }

  function appliquer(change) {
    const { bouton, appuye, evenement } = change;
    if (bouton in BROCHES_BOUTONS) {
      evenements++;
      brancher(BROCHES_BOUTONS[bouton], appuye ? 0 : 1, evenement);
    } else if (croixRetenus.length > 0 || (!appuye && reel() < croixLibre)) {
      croixRetenus.push(change);
    } else changerCroix(change);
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

  // --- Radio ---------------------------------------------------------------------
  // The air, as the page writes it: the other boards, in the time of this board.
  const ble = creerBle({
    maintenant: reel,
    publier: (etat) => courrier.annonce({ ...etat, depuis: origine + etat.depuis }),
    transmettre: courrier.lien,
  });
  let irqRadio = false; // the program has a handler
  function suivreAir() {
    for (const { adresse, distance, etat } of memoire.voisins()) {
      ble.entendre(adresse, distance, etat && { ...etat, depuis: etat.depuis - origine });
    }
    for (const { adresse, message } of memoire.messages()) ble.recevoir(adresse, message);
    modulesPage.suivre();
    if (memoire.placeAttendue()) courrier.place();
  }
  // The first event of the radio up to t, null without one; lost without a handler.
  function evenementRadio(t) {
    suivreAir();
    if (!irqRadio) {
      while (ble.prochain(t) !== null) {
        ble.lire();
        ble.repondre(0);
      }
      return null;
    }
    return ble.prochain(t);
  }
  const radio = {
    numero: NUMERO_RADIO,
    adresse: memoire.adresse(),
    activer(oui) {
      if (oui) memoire.radio();
      return ble.activer(oui);
    },
    get actif() {
      return ble.actif;
    },
    irq(oui) {
      irqRadio = oui;
    },
    annoncer: (...args) => ble.annoncer(...args),
    scanner: (...args) => ble.scanner(...args),
    arreterScan: () => ble.arreterScan(),
    connecter: (...args) => ble.connecter(...args),
    annulerConnexion: () => ble.annulerConnexion(),
    inscrire: () => ble.inscrire(),
    gatt: ble.gatt,
    lire: () => ble.lire(),
    repondre: (resultat) => ble.repondre(resultat),
    get scanFini() {
      return ble.scanFini;
    },
  };

  // --- Callbacks -----------------------------------------------------------------
  let masque = false; // interrupts disabled
  let evenements = 0; // callbacks and changes of the buttons up to now
  let debutSerie = null; // of the calls of suivant() that follow one another
  let radioDonnee = -Infinity; // when the last event of the radio was given (reel())
  let radioLibre = true; // the program has waited since

  function commencer(numero, evenement) {
    rappel = { evenement: Math.max(evenement, lu), debut: reel() };
    evenements++;
    return numero;
  }

  // The levels follow the buttons, but no callback can run now: it will.
  function suivreBoutons() {
    if (rappel && reel() - rappel.debut < NIVEAUX_FIGES_MS) return;
    const avant = instant();
    const maintenant = reel();
    suivreCroix();
    for (let c; (c = changement(avant, maintenant));) appliquer(c);
  }

  const reglage = (nom) => memoire.reglage(nom);
  // The notes of the buzzer, for the microphone that hears them: [{ debut, fin, hz }] in ms
  // of reel(), the last ones. hz 0: silence.
  const sons = [{ debut: 0, fin: 0, hz: 0 }];
  const SONS_GARDES = 32;
  const sonneA = (t) => sons.at(-1).hz > 0 && t < sons.at(-1).fin;
  // hz (0: silence) for duree ms (0: until the next note). Nothing when it changes nothing: a
  // program may say it again at each round of its loop.
  function jouer(hz, duree = 0) {
    const dernier = sons.at(-1);
    const debut = Math.max(instant(), reel() - RETARD_NOTE_MS, dernier.debut);
    const fin = duree > 0 ? debut + duree : Infinity;
    if (hz > 0 ? sonneA(debut) && hz === dernier.hz && fin === dernier.fin : !sonneA(debut)) return;
    dernier.fin = Math.min(dernier.fin, debut);
    sons.push({ debut, fin, hz });
    if (sons.length > SONS_GARDES) sons.shift();
    if (memoire.noter(origine + debut, hz, origine + fin)) courrier.son();
    if (audible(hz) && !memoire.ecoute()) sonMuet();
  }
  // To the page only, at the time t of reel(): the note that sounds then, or silence.
  function redire(t, hz, fin) {
    if (memoire.noter(origine + t, hz, origine + fin)) courrier.son();
  }
  const consommation = creerConsommation({
    leds: () => bitsLed,
    sonne: () => sonneA(reel()),
  });
  const temperature = () => reglage('temperature');
  // One motion for the two chips that measure it.
  const mouvement = creerMouvement({
    reglage: (nom) => (ACTIONS.has(nom) ? dater(nom).vu : reglage(nom)),
    maintenant: () => origine + reel(),
  });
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
    0x3b: creerDaplink({ stockage: coteCarte(stockage), maintenant: reel }),
  });
  const externes = creerBus();
  const micro = creerMicro({
    reglage,
    // The time of the buttons is that of the page: the one of the board from it.
    claquement: () => dater('claquement').vu - origine,
    sons: () => sons,
  });

  return {
    reel,
    temps, // for the program only
    // A stop of the step by step, from figer() to reprendre(): nothing of the program runs, and
    // this time does not exist for its clock, its timers nor its notes (but AVANCE_BOUTON_MS).
    figer() {
      gel = horloge();
      if (sonneA(reel())) redire(reel(), 0, Infinity);
    },
    reprendre() {
      const repart = horloge();
      let change = false;
      for (let c; (c = memoire.changement(Infinity, repart));) {
        change ||= c.temps >= gel;
        changementsDates.push({ ...c, evenement: Math.min(c.temps, gel) - origine });
      }
      // The modules of the page, at the time of the stop.
      const arret = repart - gel;
      origine += arret;
      change = modulesPage.suivre() || change;
      origine -= arret;
      const duree = Math.max(0, arret - (change ? AVANCE_BOUTON_MS : 0));
      // An action asked during the stop is of then, as a button.
      for (const action of ACTIONS) {
        const date = dater(action);
        date.vu = Math.min(date.vu, gel) + duree;
      }
      origine += duree;
      if (sonneA(reel())) redire(reel(), sons.at(-1).hz, sons.at(-1).fin);
    },
    // Rows of the screen, from the driver: to the page, and to what the board draws.
    afficher(octets, y) {
      consommation.afficher(octets, y);
      memoire.montrer(octets, y);
    },
    // tone() and no_tone() of the buzzer (scripts/simulateur.mjs): duree 0, until the next.
    son: jouer,
    // The program has ended. By itself (seule), a note that has an end plays up to it, as the
    // soft timer of the library does on the board; otherwise, silence.
    finir(seule) {
      if (!seule || sons.at(-1).fin === Infinity) jouer(0);
    },
    micro,
    // The radio: bluetooth.BLE of python/bluetooth.py (puces/ble.mjs).
    radio,
    evenements: () => evenements,
    bus: { I2CINT: internes, I2CEXT: externes },
    // SPI2, on the edge connector: the bytes read on MISO (P14) while envoyes leave on MOSI
    // (P15), themselves with a wire between the two, else zeros. Then whether P16 is low.
    spi: {
      relie: () => Boolean(reglage('filP14P15')),
      transferer: (envoyes, relie) => (relie ? [...envoyes] : envoyes.map(() => 0)),
      selectionne,
    },
    // machine.UART(1): the Jacdac line (puces/ligneJacdac.mjs).
    // The program finds there the modules as the page has them now.
    jacdac: {
      ouvrir(baud, taille) {
        modulesPage.suivre();
        ligneJacdac.ouvrir(baud, taille);
      },
      fermer: ligneJacdac.fermer,
      disponibles() {
        modulesPage.suivre();
        return ligneJacdac.disponibles();
      },
      lire(n) {
        modulesPage.suivre();
        return ligneJacdac.lire(n);
      },
      ecrire(octets) {
        modulesPage.suivre();
        ligneJacdac.ecrire(octets);
      },
      // For what follows the line (suiviJacdac), without a word to the page.
      avancer: () => ligneJacdac.avancer(reel()),
      terminer: ligneJacdac.terminer,
      modules: ligneJacdac.modules,
    },
    // The modules of the page (puces/externes.mjs): those of now, for a line of the console; then
    // all that it does not know yet of them, before the end of what runs.
    accorderModules: modulesPage.accorder,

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
      const rang = rangBord(broches[numero]);
      if (A_LA_MASSE.includes(BORD[rang])) memoire.entree(rang, mode === ENTREE);
      // Taken away from its timer.
      if (broches[numero].nom === BUZZER && mode !== ALTERNATIF) jouer(0);
    },
    ecrireBroche(numero, valeur) {
      varier(broches[numero], () => (broches[numero].sortie = valeur ? 1 : 0));
    },
    // The digital input of an analog pin is off.
    lireBroche: (numero) => (broches[numero].mode === ANALOGIQUE ? 0 : niveau(broches[numero])),
    modeBroche: (numero) => broches[numero].mode,

    // machine.ADC: whether the pin has one; then its reading, 0 to 4095, which the panel
    // sets on the edge connector. The other pins give their level.
    adcPossible: (numero) => broches[numero].nom in CANAUX_ADC,
    lireAnalogique(numero) {
      const broche = broches[numero];
      const nom = bordDe(broche.nom);
      if (ANALOGIQUES.includes(nom)) memoire.analogique(BORD.indexOf(nom));
      const tension = ANALOGIQUES.includes(nom)
        ? reglage(`tension${nom}`)
        : (branches.get(broche.nom) ?? 0) * TENSION_MAX;
      const brut = Math.round((tension / TENSION_MAX) * PLEINE_ECHELLE);
      return Math.min(PLEINE_ECHELLE, Math.max(0, brut));
    },
    // machine.PWM: the timer of the pin, 16 * x + y for TIMx_CHy, -1 without one. Then its
    // signal, for the panel: frequence in Hz, 0 when it stops; rapport from 0 to 1.
    canalPwm(numero) {
      const canal = CANAUX_PWM[broches[numero].nom];
      return canal ? 16 * canal[0] + canal[1] : -1;
    },
    pwm(numero, frequence, rapport) {
      const rang = rangBord(broches[numero]);
      if (rang >= 0) memoire.signal(rang, frequence, rapport);
      // The buzzer without tone(). A level that does not change makes no sound.
      if (broches[numero].nom === BUZZER) jouer(rapport > 0 && rapport < 1 ? frequence : 0);
    },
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
    // depuisEvenement: from the event of the callback that runs, as a channel of a timer
    // of pyb counts from the start of its period.
    armer(numero, periode, unique, depuisEvenement = false) {
      const debut = depuisEvenement ? instantFront() : instant();
      minuteries.set(numero, { echeance: debut + periode, periode, unique });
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
      memoire.regarder();
      suivreMasses();
      if (rappel || masque) {
        suivreBoutons();
        return -1;
      }
      suivreCroix();
      const maintenant = reel();
      debutSerie ??= maintenant;
      const m = prochaineMinuterie();
      const limite = Math.min(maintenant, m?.echeance ?? Infinity);
      for (;;) {
        for (const [ligne, evenement] of attentes) {
          attentes.delete(ligne);
          return commencer(ligne, evenement);
        }
        const suivante = changement(limite, maintenant);
        if (!suivante) break;
        appliquer(suivante);
      }
      // The program runs between two events of the radio, as on the board where they come
      // a few hundred µs apart (an advertisement, then its scan response): the next one
      // waits until it has waited, or for ECART_RADIO_MS.
      const air = evenementRadio(limite);
      if (air !== null) {
        if (!radioLibre && reel() - radioDonnee < ECART_RADIO_MS) {
          debutSerie = null;
          return -1;
        }
        radioLibre = false;
        radioDonnee = reel();
        return commencer(NUMERO_RADIO, air);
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
    get enRappel() {
      return rappel !== null;
    },

    // Waits until `fin` (reel()) at most, less when there may be something to do.
    // avantAttente() may give the most ms to wait. False: it is over.
    dormir(fin, avantAttente) {
      radioLibre = true;
      const reste = fin - reel();
      if (reste <= 0) return false;
      const reveil = avantAttente() ?? Infinity;
      if (rappel) {
        memoire.attendre(Math.min(reste, PAS_RAPPEL_MS), false);
        return true;
      }
      const m = masque ? null : prochaineMinuterie();
      suivreAir();
      const air = masque || !irqRadio ? null : ble.echeance();
      const retenu = croixRetenus.length > 0 ? croixLibre : Infinity;
      const autres = Math.min(m?.echeance ?? Infinity, air ?? Infinity, retenu, reel() + reveil);
      const duree = Math.min(fin, autres) - reel();
      if (duree > 0) memoire.attendre(duree);
      return true;
    },
  };
}
