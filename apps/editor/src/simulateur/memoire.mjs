// The memory that the page and the engine share: one SharedArrayBuffer, whose
// layout is known here only. The page holds creerMemoire(); the worker builds
// coteMoteur() from the buffer that it receives. Nothing is allocated on import: a page
// that is not isolated has no SharedArrayBuffer, and imports this file too.
import { A_LA_MASSE, ANALOGIQUES, BORD, PADS } from './broches.mjs';
import { decoder, encoder } from './liaison.mjs';
import { nomsDesModules } from './modulesJacdac.mjs';
import { EMPLACEMENTS } from './puces/jacdac.mjs';
import { creerStockage } from './stockage.mjs';

// Signal: grows each time the page has something for an engine that waits.
const SIGNAL = 0;
// Image: its number, odd while the engine writes it.
const IMAGE = 1;
const LED = 2;
// Characters of output that the page has displayed (the counter wraps).
const AFFICHES = 3;
// Buttons: the ones held (a bit each), then a queue of timed changes. The page writes
// at ECRITS, the engine reads at LUS; DEBORDE: changes did not fit in it.
const TENUS = 4;
const ECRITS = 5;
const LUS = 6;
const DEBORDE = 7;
// The pins of the edge connector (BORD of broches.mjs) that the program has made inputs, and
// those that it reads with machine.ADC: a bit each, for the panel.
const ENTREES = 8;
const LUES = 9;
// The Jacdac modules (EMPLACEMENTS of puces/jacdac.mjs), a bit each: those of the program,
// those that the page has unplugged.
const JACDAC = 10;
const DEBRANCHES = 11;
// The program has turned the radio on (1) or not (0).
const RADIO = 12;
// The messages of the Bluetooth connections (liaison.mjs), a queue of bytes: the page writes at
// LIENS_ECRITS, the engine reads at LIENS_LUS, two counters that wrap. PLACE: the page keeps
// messages that did not fit, and the engine asks for them once it has made room.
const LIENS_ECRITS = 13;
const LIENS_LUS = 14;
const PLACE = 15;
// The buzzer. ECOUTE: the page plays its sound (1) or is muted (0). Its notes, a queue that
// the engine writes at NOTES_ECRITES (a counter that wraps); it never waits for the page: the
// last PLACES_NOTES stay. SONNETTE: the page has been told that there are some, and has not
// read them yet.
const ECOUTE = 16;
const NOTES_ECRITES = 17;
const SONNETTE = 18;
const DEBUT_FILE = 19; // rank of the button * 2, + 1 when it is pressed
const PLACES = 64;
const NB_ENTIERS = DEBUT_FILE + PLACES;

export const BOUTONS = Object.freeze(['A', 'B', 'MENU', 'UP', 'DOWN', 'LEFT', 'RIGHT']);
// The buttons of the Jacdac modules, which go through the same queue.
const BOUTONS_JACDAC = ['KeycapButton1', 'KeycapButton2', 'RotaryButton1', 'RotaryButton2'];
const TOUCHES = [...BOUTONS, ...BOUTONS_JACDAC];

// The actions (secousse, chute) keep the time of their last button.
const DEFAUTS = {
  temperature: 21.5,
  humidite: 45,
  pression: 1013,
  cap: 0,
  tangage: 0,
  roulis: 0,
  aimant: 0,
  distance: 500,
  batterie: 80,
  enCharge: 0,
  son: 40,
  frequenceSon: 440,
  secousse: -Infinity,
  chute: -Infinity,
  tourner: -Infinity,
  claquement: -Infinity,
  // The pins of the edge connector: a voltage (V), and a wire to GND (1) or not (0).
  ...Object.fromEntries(ANALOGIQUES.map((nom) => [`tension${nom}`, 1.65])),
  ...Object.fromEntries([...A_LA_MASSE, ...Object.keys(PADS)].map((nom) => [`masse${nom}`, 0])),
  // The Jacdac modules: their cursor (%), the position of a Rotary Button (clicks).
  ...Object.fromEntries(
    EMPLACEMENTS.filter(({ genre }) => !['KeycapButton', 'RgbRing'].includes(genre)).map(
      ({ cle, genre }) => [cle, genre === 'LightSensor' ? 50 : 0],
    ),
  ),
};
const CAPTEURS = Object.keys(DEFAUTS);

export const LARGEUR = 240;
export const HAUTEUR = 240;
const OCTETS_PAR_LIGNE = LARGEUR / 2;
const TAILLE_IMAGE = OCTETS_PAR_LIGNE * HAUTEUR;

const DEBUT_REGLAGES = 8 * Math.ceil((4 * NB_ENTIERS) / 8);
const DEBUT_HEURES = DEBUT_REGLAGES + 8 * CAPTEURS.length;
// The signals of the pins of the edge connector, three numbers each: frequency (Hz, 0 when
// there is none), duty cycle (0 to 1), and the time of the page until which it holds.
const PAR_SIGNAL = 3;
const DEBUT_SIGNAUX = DEBUT_HEURES + 8 * PLACES;
// Until when a Jacdac module blinks (time of the page), after identify().
const DEBUT_IDENTIFIES = DEBUT_SIGNAUX + 8 * PAR_SIGNAL * BORD.length;
// The RGB Rings: 8 pixels of 3 bytes, then the brightness, each.
const PAR_ANNEAU = 25;
const ANNEAUX = EMPLACEMENTS.filter(({ genre }) => genre === 'RgbRing').map(({ cle }) => cle);
const DEBUT_ANNEAUX = DEBUT_IDENTIFIES + 8 * EMPLACEMENTS.length;
// The radio (puces/ble.mjs): the address of the board (6 bytes), then the other boards of
// the air (air.mjs), a slot each, which the page writes: a version, odd while it writes
// (Int32), then depuis (time of the page), intervalle (ms, 0: it does not advertise) and
// distance (m) (Float64), then the address, connectable, the lengths of adv and of resp
// (RESP_ABSENTE: none) and their bytes.
const DEBUT_ADRESSE = DEBUT_ANNEAUX + 8 * Math.ceil((PAR_ANNEAU * ANNEAUX.length) / 8);
export const NB_VOISINS = 16;
const DONNEES_MAX = 31;
const RESP_ABSENTE = 255;
const PAR_VOISIN = 6 + 3 + 2 * DONNEES_MAX;
const DEBUT_VERSIONS = DEBUT_ADRESSE + 8;
const DEBUT_NOMBRES = DEBUT_VERSIONS + 4 * NB_VOISINS;
const DEBUT_VOISINS = DEBUT_NOMBRES + 8 * 3 * NB_VOISINS;
// A power of two. The 4 connections of a board, each with 12 updates of the largest size on
// their way (puces/gatt.mjs), take less.
export const TAILLE_LIENS = 32 * 1024;
const DEBUT_LIENS = DEBUT_VOISINS + 8 * Math.ceil((PAR_VOISIN * NB_VOISINS) / 8);
// The notes of the buzzer, three numbers each: start (time of the page), frequency (Hz, 0:
// silence) and end (Infinity: until the next one). A power of two.
export const PLACES_NOTES = 256;
const PAR_NOTE = 3;
const DEBUT_NOTES = DEBUT_LIENS + TAILLE_LIENS;
const DEBUT_IMAGE = DEBUT_NOTES + 8 * PAR_NOTE * PLACES_NOTES;
const TAILLE = DEBUT_IMAGE + TAILLE_IMAGE;
// The distance of another board until the pupil sets it (m).
export const DISTANCE_DEFAUT = 1;

// Beyond this output not yet displayed, the program waits for the page.
export const LIMITE_NON_AFFICHE = 256 * 1024;

const ESSAIS_IMAGE = 3;

// The time of the page and of the worker, in milliseconds: the same for both.
export const horlogeCommune = () => performance.timeOrigin + performance.now();

const vuesDe = (tampon) => ({
  entiers: new Int32Array(tampon, 0, NB_ENTIERS),
  reglages: new Float64Array(tampon, DEBUT_REGLAGES, CAPTEURS.length),
  heures: new Float64Array(tampon, DEBUT_HEURES, PLACES),
  signaux: new Float64Array(tampon, DEBUT_SIGNAUX, PAR_SIGNAL * BORD.length),
  identifies: new Float64Array(tampon, DEBUT_IDENTIFIES, EMPLACEMENTS.length),
  anneaux: new Uint8Array(tampon, DEBUT_ANNEAUX, PAR_ANNEAU * ANNEAUX.length),
  adresse: new Uint8Array(tampon, DEBUT_ADRESSE, 6),
  versions: new Int32Array(tampon, DEBUT_VERSIONS, NB_VOISINS),
  nombres: new Float64Array(tampon, DEBUT_NOMBRES, 3 * NB_VOISINS),
  voisins: new Uint8Array(tampon, DEBUT_VOISINS, PAR_VOISIN * NB_VOISINS),
  liens: new Uint8Array(tampon, DEBUT_LIENS, TAILLE_LIENS),
  notes: new Float64Array(tampon, DEBUT_NOTES, PAR_NOTE * PLACES_NOTES),
  image: new Uint8Array(tampon, DEBUT_IMAGE, TAILLE_IMAGE),
});

const memeAdresse = (a, b) => a.every((octet, i) => octet === b[i]);

// A random static address: the two high bits of its first byte set.
export function nouvelleAdresse() {
  const adresse = crypto.getRandomValues(new Uint8Array(6));
  adresse[0] |= 0xc0;
  return adresse;
}

function rangDe(liste, nom) {
  const rang = liste.indexOf(nom);
  if (rang < 0) throw new Error(`simulator: unknown name ${JSON.stringify(nom)}`);
  return rang;
}

// The side of the page. The buffer serves one engine: renouveler() before the next.
// horloge: of the page, for the time of the changes of the buttons.
const ATTITUDE = ['cap', 'tangage', 'roulis'];

export function creerMemoire({ horloge = horlogeCommune } = {}) {
  let vues;
  let imageLue = 0;
  let notesLues = 0;
  let enAttente = []; // messages of the connections that did not fit, in their order

  function nouveau() {
    vues = vuesDe(new SharedArrayBuffer(TAILLE));
  }
  nouveau();
  vues.reglages.set(Object.values(DEFAUTS));
  vues.adresse.set(nouvelleAdresse());
  // The config zone and the file of the DAPLink chip: kept for the whole session.
  const stockage = creerStockage();

  function reveiller() {
    Atomics.add(vues.entiers, SIGNAL, 1);
    Atomics.notify(vues.entiers, SIGNAL);
  }

  function changerBouton(nom, appuye) {
    const rang = rangDe(TOUCHES, nom);
    const { entiers, heures } = vues;
    const bit = 1 << rang;
    if (!!(Atomics.load(entiers, TENUS) & bit) === appuye) return;
    if (appuye) Atomics.or(entiers, TENUS, bit);
    else Atomics.and(entiers, TENUS, ~bit);
    const ecrits = Atomics.load(entiers, ECRITS);
    if (ecrits - Atomics.load(entiers, LUS) < PLACES) {
      heures[ecrits % PLACES] = horloge();
      entiers[DEBUT_FILE + (ecrits % PLACES)] = 2 * rang + (appuye ? 1 : 0);
      Atomics.store(entiers, ECRITS, ecrits + 1);
    } else {
      // Lost, but not its result: TENUS is right.
      Atomics.store(entiers, DEBORDE, 1);
    }
    reveiller();
  }

  // A message, after its length (2 bytes): false when there is no room for it.
  function deposer(trame) {
    const { entiers, liens } = vues;
    const ecrits = Atomics.load(entiers, LIENS_ECRITS);
    const occupes = (ecrits - Atomics.load(entiers, LIENS_LUS)) | 0;
    if (occupes + 2 + trame.length > TAILLE_LIENS) return false;
    const mettre = (rang, octet) => (liens[(ecrits + rang) & (TAILLE_LIENS - 1)] = octet);
    mettre(0, trame.length >> 8);
    mettre(1, trame.length & 0xff);
    trame.forEach((octet, i) => mettre(2 + i, octet));
    Atomics.store(entiers, LIENS_ECRITS, (ecrits + 2 + trame.length) | 0);
    return true;
  }

  function deposerTout() {
    const avant = enAttente.length;
    const essayer = () => {
      while (enAttente.length > 0 && deposer(enAttente[0])) enAttente.shift();
    };
    essayer();
    if (enAttente.length > 0) {
      // Then again: the engine tells the room that it makes after it has seen PLACE, not
      // that of just before.
      Atomics.store(vues.entiers, PLACE, 1);
      essayer();
    }
    if (enAttente.length < avant) reveiller();
  }

  // The slot of the board silent for the longest, -1 when they all advertise: a tab
  // reloaded has a new address, and its old one is silent for ever.
  function plusSilencieux() {
    let choisi = -1;
    for (let r = 0; r < NB_VOISINS; r++) {
      const [depuis, intervalle] = vues.nombres.subarray(3 * r, 3 * r + 2);
      if (intervalle > 0) continue;
      if (choisi < 0 || depuis < vues.nombres[3 * choisi]) choisi = r;
    }
    return choisi;
  }

  return {
    // What the worker receives.
    get tampon() {
      return vues.entiers.buffer;
    },
    // creerStockage() of stockage.mjs: its tampon goes to the worker too.
    stockage,

    // A new buffer for the next engine, that the former one cannot write to. The
    // settings, the held buttons, the image and the LED stay as they are until the next
    // program starts.
    renouveler() {
      const avant = vues;
      nouveau();
      enAttente = [];
      notesLues = 0;
      vues.reglages.set(avant.reglages);
      vues.image.set(avant.image);
      // Even: an engine stopped while it wrote the image left an odd number.
      const numero = Atomics.load(avant.entiers, IMAGE);
      Atomics.store(vues.entiers, IMAGE, (numero + (numero & 1)) | 0);
      Atomics.store(vues.entiers, LED, Atomics.load(avant.entiers, LED));
      Atomics.store(vues.entiers, TENUS, Atomics.load(avant.entiers, TENUS));
      for (const i of [ENTREES, LUES, JACDAC, DEBRANCHES, RADIO, ECOUTE])
        Atomics.store(vues.entiers, i, Atomics.load(avant.entiers, i));
      vues.signaux.set(avant.signaux);
      vues.identifies.set(avant.identifies);
      vues.anneaux.set(avant.anneaux);
      for (const nom of ['adresse', 'versions', 'nombres', 'voisins']) vues[nom].set(avant[nom]);
    },

    // The address of the board, 6 bytes, for the whole session.
    get adresse() {
      return vues.adresse.slice();
    },
    // The program has turned the radio on, until the next one starts.
    get radio() {
      return Atomics.load(vues.entiers, RADIO) === 1;
    },
    // What the air says of another board (adresse, 6 bytes): what it advertises, etat
    // { depuis (time of the page), intervalle (ms, 0: nothing), connectable, adv, resp
    // (Uint8Array, resp null without one) }, and its distance (m). Either may be left out.
    voisin(adresse, { etat, distance } = {}) {
      const { versions, nombres, voisins } = vues;
      const octets = (rang) => voisins.subarray(PAR_VOISIN * rang, PAR_VOISIN * (rang + 1));
      let rang = versions.findIndex((v, r) => v !== 0 && memeAdresse(adresse, octets(r)));
      if (rang < 0) rang = versions.indexOf(0);
      const neuf = rang < 0 || Atomics.load(versions, rang) === 0;
      if (rang < 0) rang = plusSilencieux();
      if (rang < 0) return; // the air is full of boards that advertise
      Atomics.add(versions, rang, 1);
      const zone = octets(rang);
      if (neuf) {
        zone.fill(0);
        zone.set(adresse);
        zone[8] = RESP_ABSENTE;
        nombres.set([0, 0, DISTANCE_DEFAUT], 3 * rang);
      }
      if (distance !== undefined) nombres[3 * rang + 2] = distance;
      // A board that stops advertising tells it too: intervalle 0.
      if (etat) {
        nombres[3 * rang] = etat.depuis;
        nombres[3 * rang + 1] = etat.intervalle;
        zone[6] = etat.connectable ? 1 : 0;
        zone[7] = etat.adv?.length ?? 0;
        zone[8] = etat.resp ? etat.resp.length : RESP_ABSENTE;
        zone.set(etat.adv ?? [], 9);
        zone.set(etat.resp ?? [], 9 + DONNEES_MAX);
      }
      Atomics.add(versions, rang, 1);
      reveiller();
    },

    // A message of a connection (liaison.mjs) that the board adresse (6 bytes) sent. None is
    // lost: those that do not fit wait here.
    recevoir(adresse, message) {
      enAttente.push(encoder(adresse, message));
      deposerTout();
    },
    // The engine has made room for them.
    deposerTout,

    // nom: one of BOUTONS, or the button of a Jacdac module ('KeycapButton1',
    // 'RotaryButton2'). Nothing happens when it is already so.
    appuyer: (nom) => changerBouton(nom, true),
    relacher: (nom) => changerBouton(nom, false),

    // capteur: 'temperature' (°C), 'humidite' (%), 'pression' (hPa), 'cap', 'tangage' or
    // 'roulis' (degrees), 'aimant' (µT) (mouvement.mjs)... 'tensionP2' (V) and 'masseP1'
    // (1 wired to GND, 0 not) for the pins of the edge connector, 'masseP24' for a pad.
    // A change of the attitude stops the board that turns: the pupil holds it again.
    regler(capteur, valeur) {
      vues.reglages[rangDe(CAPTEURS, capteur)] = valeur;
      if (ATTITUDE.includes(capteur)) vues.reglages[rangDe(CAPTEURS, 'tourner')] = -Infinity;
      // A wire to GND may call a callback of the program that waits.
      if (capteur.startsWith('masse')) reveiller();
    },
    // action: 'secousse', 'chute' or 'tourner', which starts now.
    declencher(action) {
      vues.reglages[rangDe(CAPTEURS, action)] = horloge();
    },
    reglage: (capteur) => vues.reglages[rangDe(CAPTEURS, capteur)],

    // The image, 240 rows of 120 bytes: two pixels a byte, the left one in the high
    // bits, each an index in PALETTE (palette.mjs). null when it is the one read last,
    // or when the engine is writing it: the next call has it.
    lireImage() {
      for (let i = 0; i < ESSAIS_IMAGE; i++) {
        const numero = Atomics.load(vues.entiers, IMAGE);
        if (numero === imageLue) return null;
        if (numero & 1) continue;
        const copie = vues.image.slice();
        if (Atomics.load(vues.entiers, IMAGE) !== numero) continue;
        imageLue = numero;
        return copie;
      }
      return null;
    },

    // The pins of the edge connector that the program uses, by their name ('P2'), in the
    // order of BORD: { entrees, analogiques, signaux }; signaux: [{ broche, frequence,
    // rapport }], frequence in Hz, rapport from 0 to 1. maintenant: the time of the page.
    lireBroches(maintenant = horloge()) {
      const marquees = (i) => BORD.filter((_, rang) => Atomics.load(vues.entiers, i) & (1 << rang));
      const signaux = [];
      BORD.forEach((broche, rang) => {
        const [frequence, rapport, jusqua] = vues.signaux.subarray(PAR_SIGNAL * rang);
        if (frequence > 0 && maintenant < jusqua) signaux.push({ broche, frequence, rapport });
      });
      return { entrees: marquees(ENTREES), analogiques: marquees(LUES), signaux };
    },

    // The Jacdac modules of the program, in the order of EMPLACEMENTS: [{ cle, genre, nom,
    // branche, identifie (it blinks), anneau ({ pixels, luminosite } for a RGB Ring) }].
    // maintenant: the time of the page.
    lireJacdac(maintenant = horloge()) {
      const { entiers, identifies, anneaux } = vues;
      const presents = Atomics.load(entiers, JACDAC);
      const debranches = Atomics.load(entiers, DEBRANCHES);
      const emplacements = EMPLACEMENTS.filter((_, rang) => presents & (1 << rang));
      const noms = nomsDesModules(emplacements.map(({ cle }) => cle));
      const modules = emplacements.map(({ cle, genre }) => {
        const rang = EMPLACEMENTS.findIndex((e) => e.cle === cle);
        const module = {
          cle,
          genre,
          nom: noms[cle],
          branche: !(debranches & (1 << rang)),
          identifie: maintenant < identifies[rang],
        };
        if (genre === 'RgbRing') {
          const debut = PAR_ANNEAU * ANNEAUX.indexOf(cle);
          const octets = anneaux.slice(debut, debut + PAR_ANNEAU);
          module.anneau = { pixels: [...octets.subarray(0, 24)], luminosite: octets[24] };
        }
        return module;
      });
      return { modules };
    },
    // cle: of EMPLACEMENTS; plugged (branche true) or not.
    brancherJacdac(cle, branche) {
      const bit =
        1 <<
        rangDe(
          EMPLACEMENTS.map((e) => e.cle),
          cle,
        );
      if (branche) Atomics.and(vues.entiers, DEBRANCHES, ~bit);
      else Atomics.or(vues.entiers, DEBRANCHES, bit);
      reveiller();
    },

    // The page plays the sound of the buzzer, or is muted, as at first.
    ecouter(oui) {
      Atomics.store(vues.entiers, ECOUTE, oui ? 1 : 0);
    },
    // The notes of the buzzer since the last call, in their order: [{ debut, hz, fin }], as
    // noter() of the engine writes them; the last ones only when there were too many.
    lireNotes() {
      const { entiers, notes } = vues;
      // Before the queue: a note that comes meanwhile rings again.
      Atomics.store(entiers, SONNETTE, 0);
      const ecrites = Atomics.load(entiers, NOTES_ECRITES);
      const nombre = Math.min((ecrites - notesLues) | 0, PLACES_NOTES);
      const lues = Array.from({ length: nombre }, (_, i) => {
        const rang = (ecrites - nombre + i) & (PLACES_NOTES - 1);
        const [debut, hz, fin] = notes.slice(PAR_NOTE * rang, PAR_NOTE * (rang + 1));
        return { debut, hz, fin };
      });
      notesLues = ecrites;
      // The engine may have written over the oldest ones, and be writing over the next.
      const ajoutees = (Atomics.load(entiers, NOTES_ECRITES) - ecrites) | 0;
      return lues.slice(Math.max(0, nombre + ajoutees + 1 - PLACES_NOTES));
    },

    // { rouge, vert, bleu }: lit or not.
    lireLed() {
      const bits = Atomics.load(vues.entiers, LED);
      return { rouge: !!(bits & 1), vert: !!(bits & 2), bleu: !!(bits & 4) };
    },

    // texte: the text of a message "sortie", once it is displayed. Without it, the
    // program waits after LIMITE_NON_AFFICHE characters.
    accuser(texte) {
      Atomics.add(vues.entiers, AFFICHES, texte.length);
      reveiller();
    },
  };
}

// The side of the engine, in a thread that may wait.
export function coteMoteur(tampon) {
  const { entiers, reglages, heures, image, signaux, identifies, anneaux } = vuesDe(tampon);
  const { adresse, versions, nombres, voisins, liens, notes } = vuesDe(tampon);
  const versionsLues = new Int32Array(NB_VOISINS);
  const rangJacdac = (cle) =>
    rangDe(
      EMPLACEMENTS.map((e) => e.cle),
      cle,
    );
  const sansSignal = new Int32Array(new SharedArrayBuffer(4));
  let envoyes = Atomics.load(entiers, AFFICHES);
  let tenus = 0; // the buttons as the engine knows them
  let vu = 0; // the signal when the board last looked at the page

  const changer = (rang, appuye, temps) => {
    tenus ^= 1 << rang;
    return { bouton: TOUCHES[rang], appuye, temps };
  };

  function ecrireImage(changer) {
    Atomics.add(entiers, IMAGE, 1);
    changer();
    Atomics.add(entiers, IMAGE, 1);
  }

  return {
    // A program starts: black screen, LED off. Gives the buttons already held, whose
    // former changes are forgotten.
    demarrer() {
      ecrireImage(() => image.fill(0));
      Atomics.store(entiers, LED, 0);
      Atomics.store(entiers, ENTREES, 0);
      Atomics.store(entiers, LUES, 0);
      signaux.fill(0);
      Atomics.store(entiers, JACDAC, 0);
      Atomics.store(entiers, DEBRANCHES, 0);
      Atomics.store(entiers, RADIO, 0);
      identifies.fill(0);
      anneaux.fill(0);
      Atomics.store(entiers, DEBORDE, 0);
      Atomics.store(entiers, LUS, Atomics.load(entiers, ECRITS));
      // Messages for the program before.
      Atomics.store(entiers, LIENS_LUS, Atomics.load(entiers, LIENS_ECRITS));
      // After the queue: a change made meanwhile is in one or in both, never in none.
      tenus = Atomics.load(entiers, TENUS);
      return TOUCHES.filter((_, rang) => tenus & (1 << rang));
    },

    // The next change of a button, not later than avant, as { bouton, appuye, temps };
    // null without one. maintenant: the time of the engine, by which every change that
    // is already there took place: the clock of the page may be a few ms ahead.
    changement(avant, maintenant = Infinity) {
      for (;;) {
        const lus = Atomics.load(entiers, LUS);
        if (lus === Atomics.load(entiers, ECRITS)) break;
        const temps = Math.min(heures[lus % PLACES], maintenant);
        if (temps > avant) return null;
        const code = entiers[DEBUT_FILE + (lus % PLACES)];
        Atomics.store(entiers, LUS, lus + 1);
        const rang = code >> 1;
        const appuye = !!(code & 1);
        if (!!(tenus & (1 << rang)) !== appuye) return changer(rang, appuye, temps);
      }
      // The queue was too short: the buttons whose last change did not fit in it.
      if (Atomics.exchange(entiers, DEBORDE, 0)) {
        const ecart = tenus ^ Atomics.load(entiers, TENUS);
        const rang = TOUCHES.findIndex((_, i) => ecart & (1 << i));
        if (rang >= 0) {
          Atomics.store(entiers, DEBORDE, 1); // perhaps not the only one
          return changer(rang, !(tenus & (1 << rang)), Math.min(avant, maintenant));
        }
      }
      return null;
    },

    reglage: (capteur) => reglages[rangDe(CAPTEURS, capteur)],

    // The address of the board, 6 bytes.
    adresse: () => adresse.slice(),
    // The program turns the radio on.
    radio() {
      Atomics.store(entiers, RADIO, 1);
    },
    // The other boards whose slot changed since the last call: [{ adresse, distance, etat }],
    // as voisin() of the page writes them; etat null before the board advertised once.
    voisins() {
      const changes = [];
      for (let rang = 0; rang < NB_VOISINS; rang++) {
        for (;;) {
          const version = Atomics.load(versions, rang);
          if (version === versionsLues[rang] || version & 1) break;
          const zone = voisins.slice(PAR_VOISIN * rang, PAR_VOISIN * (rang + 1));
          const [depuis, intervalle, distance] = nombres.slice(3 * rang, 3 * rang + 3);
          if (Atomics.load(versions, rang) !== version) continue;
          versionsLues[rang] = version;
          // depuis 0: the board never told what it advertises.
          const etat = depuis
            ? {
                depuis,
                intervalle,
                connectable: zone[6] === 1,
                adv: zone.slice(9, 9 + zone[7]),
                resp:
                  zone[8] === RESP_ABSENTE
                    ? null
                    : zone.slice(9 + DONNEES_MAX, 9 + DONNEES_MAX + zone[8]),
              }
            : null;
          changes.push({ adresse: zone.slice(0, 6), distance, etat });
          break;
        }
      }
      return changes;
    },

    // The messages of the connections that came since the last call, in their order:
    // [{ adresse, message }] (liaison.mjs).
    messages() {
      const recus = [];
      let lus = Atomics.load(entiers, LIENS_LUS);
      const ecrits = Atomics.load(entiers, LIENS_ECRITS);
      const octet = (rang) => liens[(lus + rang) & (TAILLE_LIENS - 1)];
      while (lus !== ecrits) {
        const taille = (octet(0) << 8) | octet(1);
        recus.push(decoder(Uint8Array.from({ length: taille }, (_, i) => octet(2 + i))));
        lus = (lus + 2 + taille) | 0;
      }
      if (recus.length > 0) Atomics.store(entiers, LIENS_LUS, lus);
      return recus;
    },
    // After messages(): the page has others that did not fit, to ask for (deposerTout()).
    // True once for each time that it keeps some.
    placeAttendue: () => Atomics.exchange(entiers, PLACE, 0) === 1,

    // The Jacdac modules of the program: keys of EMPLACEMENTS.
    jacdac(cles) {
      Atomics.store(
        entiers,
        JACDAC,
        cles.reduce((bits, cle) => bits | (1 << rangJacdac(cle)), 0),
      );
    },
    // What the page sets for a module: { branche, valeur }, its cursor (%) or the position
    // of a Rotary Button (clicks).
    moduleJacdac(cle) {
      return {
        branche: !(Atomics.load(entiers, DEBRANCHES) & (1 << rangJacdac(cle))),
        valeur: CAPTEURS.includes(cle) ? reglages[rangDe(CAPTEURS, cle)] : 0,
      };
    },
    // A RGB Ring shows pixels (24 bytes) at luminosite (u0.8).
    anneau(cle, pixels, luminosite) {
      const debut = PAR_ANNEAU * ANNEAUX.indexOf(cle);
      anneaux.set(pixels.subarray(0, 24), debut);
      anneaux[debut + 24] = luminosite;
    },
    // A module blinks until jusqua, a time of the page.
    identifier(cle, jusqua) {
      identifies[rangJacdac(cle)] = jusqua;
    },

    // The board looks at the page: before it reads anything of it, so that a change made
    // meanwhile still wakes up attendre().
    regarder() {
      vu = Atomics.load(entiers, SIGNAL);
    },

    // octets: whole rows of the image, from the row y.
    montrer(octets, y) {
      ecrireImage(() => image.set(octets, y * OCTETS_PAR_LIGNE));
    },
    // rang: of a pin in BORD. It is an input, or not any more.
    entree(rang, oui) {
      if (oui) Atomics.or(entiers, ENTREES, 1 << rang);
      else Atomics.and(entiers, ENTREES, ~(1 << rang));
    },
    // The program reads it with machine.ADC.
    analogique(rang) {
      Atomics.or(entiers, LUES, 1 << rang);
    },
    // Its signal: frequence in Hz (0: none), rapport from 0 to 1, jusqua: the time of the
    // page until which it holds (Infinity: until the next change).
    signal(rang, frequence, rapport = 0, jusqua = Infinity) {
      signaux.set([frequence, rapport, jusqua], PAR_SIGNAL * rang);
    },

    // The buzzer plays hz (0: silence) from debut to fin, times of the page, or until the next
    // note. True: the page does not know yet that there are notes to read (lireNotes()).
    noter(debut, hz, fin) {
      const ecrites = Atomics.load(entiers, NOTES_ECRITES);
      notes.set([debut, hz, fin], PAR_NOTE * (ecrites & (PLACES_NOTES - 1)));
      Atomics.store(entiers, NOTES_ECRITES, (ecrites + 1) | 0);
      return Atomics.exchange(entiers, SONNETTE, 1) === 0;
    },
    // The page plays the sound of the buzzer.
    ecoute: () => Atomics.load(entiers, ECOUTE) === 1,

    // bits: 1 red, 2 green, 4 blue.
    allumer(bits) {
      Atomics.store(entiers, LED, bits);
    },

    // Waits ms milliseconds at most, less when the page has something new since the last
    // regarder(), and not at all while a change has not been read; reveil false:
    // whatever the page does.
    attendre(ms, reveil = true) {
      if (!reveil) Atomics.wait(sansSignal, 0, 0, ms);
      else if (Atomics.load(entiers, LUS) === Atomics.load(entiers, ECRITS)) {
        Atomics.wait(entiers, SIGNAL, vu, ms);
      }
    },

    // texte was sent to the page: waits while too much of it is not displayed.
    envoye(texte) {
      envoyes = (envoyes + texte.length) | 0;
      for (;;) {
        const signal = Atomics.load(entiers, SIGNAL);
        if (((envoyes - Atomics.load(entiers, AFFICHES)) | 0) <= LIMITE_NON_AFFICHE) return;
        Atomics.wait(entiers, SIGNAL, signal);
      }
    },
  };
}
