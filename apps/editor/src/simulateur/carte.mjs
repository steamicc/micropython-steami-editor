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
import { IDENTIFICATION_MS, creerLigneJacdac } from './puces/jacdac.mjs';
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
// A button clicked during a stop of the step by step stays pressed for the program until the
// first of: APPUI_ARRET_MS of its clock after the press was given; the stop before a line that
// has already read it pressed. So each line of a loop sees the press once, and only once: a
// chain of tests, a debounce, a loop that waits for the release. The clock stands still during
// the stops, and hardly moves from one to the next.
const APPUI_ARRET_MS = 200;
// steami.Buttons ignores a change for 20 ms after the one before (DEBOUNCE_MS): the changes of a
// button that is clicked during a stop are at least so far apart, by a move of the clock.
const ECART_BOUTON_MS = 25;
// The library of a Jacdac button reuses a reply for 50 ms (_FRESH_MS), which takes many steps
// to pass: a press given from a stop, then a release after a read, each move the clock of the
// program by this.
const REPONSE_GARDEE_MS = 60;
// The callbacks of the pins have the number of their line; from this one on, the others.
const LIGNES_IRQ = 16;
// The actions of the panel, whose setting is the time when they were asked.
const ACTIONS = new Set(['secousse', 'chute', 'tourner', 'claquement']);

// stockage: the tampon of creerStockage(), kept from one program to the next; a new one by
// default. jacdac: the Jacdac modules plugged for the program (modulesJacdac.mjs); externes:
// those of the page, etat() of modulesExternes.mjs.
// courrier: the messages to the page (courrier.mjs); the times of an annonce are those of the page.
// sonMuet(): a note that the page does not play, being muted.
export function creerCarte({
  memoire,
  horloge,
  stockage = creerStockage().tampon,
  jacdac = [],
  externes: modulesDeLaPage = [],
  courrier = SANS_PAGE,
  sonMuet = () => {},
}) {
  // Of reel(), in the time of the page: it advances by what each stop has lasted (figer()).
  let origine = horloge();
  const tenus = memoire.demarrer();
  const reel = () => horloge() - origine;
  let gel = null; // the time of the page of figer()
  let reprise = -Infinity; // reel() at the last stop: what took place during it is of then
  // The buttons pressed during a stop (APPUI_ARRET_MS): button -> { donne: reel() when the
  // press was given; lus: the places of the program that read it pressed; tour: the places
  // passed since the line that read it is not known, null otherwise (suivreTour()); du: the
  // program came back to one of them; relache: it has been let go, and its release waits }.
  const clics = new Map();
  const changes = new Map(); // button -> reel() of its last change
  let lieu = null; // the place of the program at the last stop, as figer() takes it
  let demande = null; // the button that the program asks steami.Buttons for, null for all
  let enPas = false; // from a stop to the next one, not « continuer »
  let suite = null; // a change of a button that waits for the callback of the one before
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
  memoire.jacdac(jacdac);
  const ligneJacdac = creerLigneJacdac({
    modules: jacdac,
    lire: (cle) => memoire.moduleJacdac(cle),
    anneau: (cle, pixels, luminosite) => memoire.anneau(cle, pixels, luminosite),
    identifier: (cle) => memoire.identifier(cle, origine + reel() + IDENTIFICATION_MS),
    maintenant: reel,
    // The library may keep the reply for the lines that follow.
    surLecture: (cle) => noterLecture((nom) => nom === cle, true),
    autres: {
      surEcriture: (...recu) => modulesPage.surEcriture(...recu),
      surCommande: (...recu) => modulesPage.surCommande(...recu),
      identifier: (cle) => modulesPage.identifier(cle),
    },
  });
  const modulesPage = creerExternes({ ligne: ligneJacdac, memoire, courrier, maintenant: reel });
  modulesPage.accorder(modulesDeLaPage);

  // --- Clock ---------------------------------------------------------------------
  // While a callback runs, the time is the one of its event, and goes on from there:
  // the program sees when the event took place, not when the simulator told it.
  // It never goes back: an event older than what the program has read takes that time.
  let rappel = null; // { numero, evenement, debut }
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
    surLecture: (appuyees) => noterLecture((nom) => (appuyees >> CROIX[nom]) & 1),
  });
  // It answers until the program holds its reset pin down.
  croix.reset(1);
  for (const nom of tenus) if (nom in CROIX) croix.appuyer(CROIX[nom], true);
  // The button of a Jacdac module, held when the program starts.
  for (const nom of tenus) {
    if (!(nom in CROIX || nom in BROCHES_BOUTONS)) ligneJacdac.appuyer(nom, true, 0);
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

  function appliquer(changement) {
    const { bouton, appuye, temps: t } = changement;
    const pendantArret = t - origine <= reprise;
    const clic = clics.get(bouton);
    if (clic && !appuye && pendantArret) {
      clic.relache = true;
      return;
    }
    // Pressed again before its release was due: the release first, then the press when the
    // callback of the release has run, as an interrupt line keeps one event.
    if (clic?.relache) {
      espacer(bouton);
      relacher(bouton, Math.max(t - origine, reprise));
      suite = changement;
      return;
    }
    if (appuye && pendantArret) {
      espacer(bouton);
      const clic = { donne: reel(), lus: new Set(), tour: null, du: false, relache: false };
      if (relacheEcoutee(bouton)) suivreTour(clic);
      clics.set(bouton, clic);
    } else clics.delete(bouton);
    basculer(bouton, appuye, Math.max(t - origine, reprise));
  }

  // Moves the clock of the program, for its library to take the next change of a button.
  // reprise follows: the changes made during the same stop are still of it.
  function espacer(bouton) {
    const deLaCarte = bouton in BROCHES_BOUTONS || bouton in CROIX;
    const depuis = reel() - (changes.get(bouton) ?? -Infinity);
    const avance = deLaCarte ? Math.max(0, ECART_BOUTON_MS - depuis) : REPONSE_GARDEE_MS;
    origine -= avance;
    reprise += avance;
  }

  // The program has a callback for the release of this button, and none for its press.
  function relacheEcoutee(bouton) {
    const nom = BROCHES_BOUTONS[bouton];
    return [...lignes.values()].some((l) => l.broche.nom === nom && l.fronts === MONTANT);
  }

  // The line that waits for this click is not known: it is given a whole turn of the program,
  // up to the first place that it passes twice from now on.
  function suivreTour(clic) {
    clic.tour ??= new Set([lieu]);
  }

  function prochainChangement(avant, maintenant) {
    const changement = suite ?? memoire.changement(avant, maintenant);
    suite = null;
    return changement;
  }

  // The program has read as pressed the buttons for which appuye() is true. gardee: other lines
  // may get the same answer, without a read.
  function noterLecture(appuye, gardee = false) {
    // Not a callback of a pin: steami.Buttons reads the level there, for a call to come.
    if (!enPas || (rappel && rappel.numero < LIGNES_IRQ)) return;
    for (const [bouton, clic] of clics) {
      if (!appuye(bouton)) continue;
      if (rappel || gardee) suivreTour(clic);
      else if (demande === null || demande === bouton) clic.lus.add(lieu);
    }
  }

  // The program stops at this place.
  function passer(ici) {
    lieu = ici;
    demande = null;
    for (const clic of clics.values()) {
      if (clic.lus.has(lieu) || clic.tour?.has(lieu)) clic.du = true;
      clic.tour?.add(lieu);
    }
    while (relacheDue(-Infinity));
  }

  function relacher(bouton, evenement) {
    clics.delete(bouton);
    basculer(bouton, false, evenement);
  }

  // The first release that waits and is due at t, given; false without one.
  function relacheDue(t) {
    for (const [bouton, { donne, du, relache }] of clics) {
      if (!relache) continue;
      const echeance = donne + APPUI_ARRET_MS;
      if (echeance > t && !du) continue;
      if (du) espacer(bouton);
      relacher(bouton, Math.max(Math.min(echeance, instant()), reprise));
      return true;
    }
    return false;
  }

  function basculer(bouton, appuye, evenement) {
    evenements++;
    changes.set(bouton, evenement);
    if (bouton in BROCHES_BOUTONS) {
      brancher(BROCHES_BOUTONS[bouton], appuye ? 0 : 1, evenement);
    } else if (!(bouton in CROIX)) {
      ligneJacdac.appuyer(bouton, appuye, evenement);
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
    rappel = { numero, evenement: Math.max(evenement, lu), debut: reel() };
    evenements++;
    return numero;
  }

  // The levels follow the buttons, but no callback can run now: it will.
  function suivreBoutons() {
    if (rappel && reel() - rappel.debut < NIVEAUX_FIGES_MS) return;
    const avant = origine + instant();
    const maintenant = origine + reel();
    for (let c; (c = prochainChangement(avant, maintenant));) appliquer(c);
    while (relacheDue(instant()));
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
    // this time does not exist for its clock, its timers nor its notes. ici: the line where it
    // stops, with those that called it, as a text.
    figer(ici) {
      gel = horloge();
      passer(ici);
      if (sonneA(reel())) redire(reel(), 0, Infinity);
    },
    // continuer: the program goes on without a stop at the next line.
    reprendre(continuer = false) {
      enPas = !continuer;
      const arret = gel - origine;
      const duree = horloge() - gel;
      // An action asked during the stop is of then, as a button.
      for (const action of ACTIONS) {
        const date = dater(action);
        date.vu = Math.min(date.vu, gel) + duree;
      }
      origine += duree;
      reprise = arret;
      if (sonneA(arret)) redire(arret, sons.at(-1).hz, sons.at(-1).fin);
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
    // machine.UART(1): the Jacdac line (puces/jacdac.mjs).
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
    },
    // The modules of the page (puces/externes.mjs): those of now, for a line of the console; then
    // all that it does not know yet of them, before the end of what runs.
    accorderModules: modulesPage.accorder,
    rendreModules: modulesPage.rendre,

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
    // The program asks steami.Buttons for this button, up to the next stop: the library reads
    // them all at each call.
    demander(bouton) {
      if (!rappel) demande = bouton;
    },
    // The digital input of an analog pin is off.
    lireBroche(numero) {
      const broche = broches[numero];
      if (broche.mode === ANALOGIQUE) return 0;
      const valeur = niveau(broche);
      if (!valeur) noterLecture((nom) => BROCHES_BOUTONS[nom] === broche.nom);
      return valeur;
    },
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
      const maintenant = reel();
      debutSerie ??= maintenant;
      const m = prochaineMinuterie();
      const limite = Math.min(maintenant, m?.echeance ?? Infinity);
      for (;;) {
        for (const [ligne, evenement] of attentes) {
          attentes.delete(ligne);
          return commencer(ligne, evenement);
        }
        const changement = prochainChangement(origine + limite, origine + maintenant);
        if (changement) appliquer(changement);
        else if (!relacheDue(limite)) break;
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
      const aDire = modulesPage.echeance();
      const autres = Math.min(
        ...[m?.echeance ?? Infinity, air ?? Infinity, aDire, reel() + reveil],
        ...(masque
          ? []
          : [...clics.values()].filter((c) => c.relache).map((c) => c.donne + APPUI_ARRET_MS)),
      );
      const duree = Math.min(fin, autres) - reel();
      if (duree > 0) memoire.attendre(duree);
      return true;
    },
  };
}
