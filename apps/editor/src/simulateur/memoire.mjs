// The memory that the page and the engine share: one SharedArrayBuffer, whose exchanges are
// declared here only (ECHANGES), of the kinds of echanges.mjs. The page holds creerMemoire();
// the worker builds coteMoteur() from the buffer that it receives. Nothing is allocated on
// import: a page that is not isolated has no SharedArrayBuffer, and imports this file too.
import { A_LA_MASSE, ANALOGIQUES, BORD, PADS } from './broches.mjs';
import {
  derniers,
  disposer,
  enCours,
  file,
  instantanes,
  messages,
  mot,
  nombres,
  octets,
} from './echanges.mjs';
import { decoder, encoder } from './liaison.mjs';
import { nomsDesModules } from './modulesJacdac.mjs';
import { EMPLACEMENTS } from './puces/jacdac.mjs';
import { creerStockage } from './stockage.mjs';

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
  // A wire between P14 (MISO) and P15 (MOSI) of the edge connector (1), or none (0).
  filP14P15: 0,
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

// The wires to GND: the program may wait for them, not for the other settings.
const estFil = (nom) => nom.startsWith('masse');
const FILS = CAPTEURS.filter(estFil);
const REGLAGES = CAPTEURS.filter((nom) => !estFil(nom));

// The signal of a pin of the edge connector: frequency (Hz, 0 when there is none), duty cycle
// (0 to 1), and the time of the page until which it holds.
const PAR_SIGNAL = 3;
// A RGB Ring: 8 pixels of 3 bytes, then the brightness.
const PAR_ANNEAU = 25;
const ANNEAUX = EMPLACEMENTS.filter(({ genre }) => genre === 'RgbRing').map(({ cle }) => cle);
export const NB_VOISINS = 16;
const DONNEES_MAX = 31;
const RESP_ABSENTE = 255;
// The 4 connections of a board, each with 12 updates of the largest size on
// their way (puces/gatt.mjs), take less.
export const TAILLE_LIENS = 32 * 1024;
const TAILLE_CLAVIER = 4096;
const TAILLE_FRAPPE = 1024; // of one message: a longer text makes several of them
// The batches of the modules of the page: a larger one makes several messages.
const TAILLE_MODULES = 16 * 1024;
const TAILLE_MORCEAU = 4096;
const PREMIER = 1;
const DERNIER = 2;
const AUCUN = Object.freeze([]);
export const PLACES_NOTES = 256;
// Of the I2C or SPI exchanges between two sendings: a full one makes a sending.
const TAILLE_RETENUS = 256 * 1024;

const REVEIL = { reveil: true };
const ECHANGES = disposer({
  // --- What the program does, for the panel ---------------------------------------------
  image: instantanes({ octets: TAILLE_IMAGE }, 'programme'),
  led: mot('programme'),
  // The pins of the edge connector (BORD of broches.mjs) that it has made inputs, and those that
  // it reads with machine.ADC: a bit each.
  entrees: mot('programme'),
  lues: mot('programme'),
  signaux: nombres(PAR_SIGNAL * BORD.length, 'programme'),
  // It has turned the radio on (1) or not (0).
  radio: mot('programme'),
  // Its Jacdac modules (EMPLACEMENTS of puces/jacdac.mjs), a bit each; until when each one
  // blinks (time of the page), after identify(); the RGB Rings.
  jacdac: mot('programme'),
  identifies: nombres(EMPLACEMENTS.length, 'programme'),
  anneaux: octets(PAR_ANNEAU * ANNEAUX.length, 'programme'),

  // --- What the pupil sets --------------------------------------------------------------
  reglages: nombres(REGLAGES.length, 'session'),
  fils: nombres(FILS.length, 'session', REVEIL),
  // The Jacdac modules that they have unplugged, a bit each: a program finds them all plugged.
  debranches: mot('programme', REVEIL),
  // The page plays the sound of the buzzer (1) or is muted (0).
  ecoute: mot('session'),

  // --- The buttons ----------------------------------------------------------------------
  // Those held, a bit each, and their changes: [rank of the button * 2, + 1 when it is pressed;
  // time of the page]. deborde: changes did not fit in the queue.
  tenus: mot('session'),
  boutons: file({ places: 64, nombres: 2 }, REVEIL),
  deborde: mot('moteur', REVEIL),

  // --- The radio (puces/ble.mjs) --------------------------------------------------------
  // The address of the board, then the other boards of the air (air.mjs): depuis (time of the
  // page), intervalle (ms, 0: it does not advertise) and distance (m), then the address,
  // connectable, the lengths of adv and of resp (RESP_ABSENTE: none) and their bytes.
  adresse: octets(6, 'session'),
  voisins: instantanes(
    { places: NB_VOISINS, nombres: 3, octets: 6 + 3 + 2 * DONNEES_MAX },
    ...['session', REVEIL],
  ),
  // The messages of the connections (liaison.mjs).
  liens: messages(TAILLE_LIENS, REVEIL),

  // --- The Jacdac modules of the page (modulesExternes.mjs) -----------------------------
  // The batches of what it asks for, in JSON, cut in messages: PREMIER and DERNIER in the first
  // byte. A program that starts does not empty it: one may have come just after its start.
  modules: messages(TAILLE_MODULES, REVEIL),

  // --- The buzzer -----------------------------------------------------------------------
  // Its notes: start (time of the page), frequency (Hz, 0: silence) and end (Infinity: until the
  // next one).
  notes: derniers({ places: PLACES_NOTES, nombres: 3 }),

  // --- The I2C exchanges ----------------------------------------------------------------
  // Those that the next message will have (retenus.mjs): the program may compute for ever first.
  retenus: enCours({ taille: TAILLE_RETENUS }),
  retenusSpi: enCours({ taille: TAILLE_RETENUS }), // the SPI ones, as those

  // --- The output -----------------------------------------------------------------------
  // Characters that the page has displayed (the counter wraps).
  affiches: mot('moteur', REVEIL),

  // --- The keyboard ---------------------------------------------------------------------
  // What is typed in the console for the program, in UTF-8.
  clavier: messages(TAILLE_CLAVIER, REVEIL),

  // --- The end --------------------------------------------------------------------------
  // The page asks for a KeyboardInterrupt, as Ctrl-C does on the board.
  interruption: mot('moteur', REVEIL),

  // --- The step by step ---------------------------------------------------------------
  // What the engine stopped on a line waits for: a rank in ORDRES, from 1.
  ordre: mot('moteur', REVEIL),
  // The page asks for a stop (1) at the next line. Apart: it does not overwrite an order.
  pause: mot('moteur'),
});

const ORDRES = ['etape', 'continuer'];

// The distance of another board until the pupil sets it (m).
export const DISTANCE_DEFAUT = 1;

// Beyond this output not yet displayed, the program waits for the page.
export const LIMITE_NON_AFFICHE = 256 * 1024;

// The time of the page and of the worker, in milliseconds: the same for both.
export const horlogeCommune = () => performance.timeOrigin + performance.now();

// Where a setting is: its exchange, and its rank there.
const placeDe = (e, nom) =>
  estFil(nom) && FILS.includes(nom)
    ? [e.fils, FILS.indexOf(nom)]
    : [e.reglages, rangDe(REGLAGES, nom)];
const lireReglage = (e, nom) => {
  const [echange, rang] = placeDe(e, nom);
  return echange.vue[rang];
};
const ecrireReglage = (e, nom, valeur) => {
  const [echange, rang] = placeDe(e, nom);
  echange.poser([valeur], rang);
};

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

const CLES_JACDAC = EMPLACEMENTS.map(({ cle }) => cle);
const rangJacdac = (cle) => rangDe(CLES_JACDAC, cle);

const ATTITUDE = ['cap', 'tangage', 'roulis'];

// The side of the page. The buffer serves one engine: renouveler() before the next.
// horloge: of the page, for the time of the changes of the buttons.
export function creerMemoire({ horloge = horlogeCommune } = {}) {
  let imageLue = 0;

  const nouveau = () => ECHANGES.ouvrir(new SharedArrayBuffer(ECHANGES.taille), { page: true });
  let e = nouveau(); // the exchanges, seen by the page
  let suivante = null; // those of an engine that is being prepared
  // Not as the page: the engine has nothing to wake up for yet.
  const depart = ECHANGES.ouvrir(e.$tampon);
  for (const nom of CAPTEURS) ecrireReglage(depart, nom, DEFAUTS[nom]);
  e.adresse.poser(nouvelleAdresse());
  // The config zone and the file of the DAPLink chip: kept for the whole session.
  const stockage = creerStockage();

  function changerBouton(nom, appuye) {
    const rang = rangDe(TOUCHES, nom);
    const bit = 1 << rang;
    if (!!(e.tenus.lire() & bit) === appuye) return;
    if (appuye) e.tenus.lever(bit);
    else e.tenus.baisser(bit);
    // Lost when the queue is full, but not its result: tenus is right.
    if (!e.boutons.deposer([2 * rang + (appuye ? 1 : 0), horloge()])) e.deborde.ecrire(1);
  }

  // The slot of the board silent for the longest, -1 when they all advertise: a tab
  // reloaded has a new address, and its old one is silent for ever.
  function plusSilencieux() {
    let choisi = -1;
    const depuisDe = (rang) => e.voisins.zoneDe(rang)[0][0];
    for (let rang = 0; rang < NB_VOISINS; rang++) {
      const [[depuis, intervalle]] = e.voisins.zoneDe(rang);
      if (intervalle > 0) continue;
      if (choisi < 0 || depuis < depuisDe(choisi)) choisi = rang;
    }
    return choisi;
  }

  return {
    // What the worker receives.
    get tampon() {
      return e.$tampon;
    },
    // creerStockage() of stockage.mjs: its tampon goes to the worker too.
    stockage,

    // The buffer of the next engine, loaded while this one is still used: nothing of the page
    // goes there before renouveler().
    preparerSuivante() {
      suivante = nouveau();
      return suivante.$tampon;
    },
    // Another buffer for the next engine, that the former one cannot write to: that of
    // preparerSuivante(), or a new one. ECHANGES says what it finds there.
    renouveler() {
      const avant = e;
      e = suivante ?? nouveau();
      suivante = null;
      e.$reprendre(avant);
    },
    // Ctrl-C: the program gets a KeyboardInterrupt when it next looks at the board or waits.
    interrompre() {
      e.interruption.ecrire(1);
    },
    // Step by step. ordre: 'etape' (up to the next line) or 'continuer' for a program that is
    // stopped, 'pause' for one that goes on.
    ordonner(ordre) {
      if (ordre === 'pause') {
        e.pause.ecrire(1);
        return;
      }
      // A pause asked before this order is over.
      e.pause.ecrire(0);
      e.ordre.ecrire(rangDe(ORDRES, ordre) + 1);
    },

    // The address of the board, 6 bytes, for the whole session.
    get adresse() {
      return e.adresse.vue.slice();
    },
    // The program has turned the radio on, until the next one starts.
    get radio() {
      return e.radio.lire() === 1;
    },
    // What the air says of another board (adresse, 6 bytes): what it advertises, etat
    // { depuis (time of the page), intervalle (ms, 0: nothing), connectable, adv, resp
    // (Uint8Array, resp null without one) }, and its distance (m). Either may be left out.
    voisin(adresse, { etat, distance } = {}) {
      const { voisins } = e;
      const rangs = Array.from({ length: NB_VOISINS }, (_, rang) => rang);
      let rang = rangs.findIndex(
        (r) => !voisins.vide(r) && memeAdresse(adresse, voisins.zoneDe(r)[1]),
      );
      if (rang < 0) rang = rangs.findIndex(voisins.vide);
      const neuf = rang < 0 || voisins.vide(rang);
      if (rang < 0) rang = plusSilencieux();
      if (rang < 0) return; // the air is full of boards that advertise
      voisins.ecrire(rang, (nombres, zone) => {
        if (neuf) {
          zone.fill(0);
          zone.set(adresse);
          zone[8] = RESP_ABSENTE;
          nombres.set([0, 0, DISTANCE_DEFAUT]);
        }
        if (distance !== undefined) nombres[2] = distance;
        // A board that stops advertising tells it too: intervalle 0.
        if (etat) {
          nombres[0] = etat.depuis;
          nombres[1] = etat.intervalle;
          zone[6] = etat.connectable ? 1 : 0;
          zone[7] = etat.adv?.length ?? 0;
          zone[8] = etat.resp ? etat.resp.length : RESP_ABSENTE;
          zone.set(etat.adv ?? [], 9);
          zone.set(etat.resp ?? [], 9 + DONNEES_MAX);
        }
      });
    },

    // A message of a connection (liaison.mjs) that the board adresse (6 bytes) sent. None is
    // lost: those that do not fit wait here.
    recevoir(adresse, message) {
      e.liens.deposer(encoder(adresse, message));
    },
    // The engine has made room for them.
    deposerTout() {
      e.liens.deposerTout();
      e.clavier.deposerTout();
      e.modules.deposerTout();
    },
    // lot: a batch of modulesExternes.mjs, plain objects, whose bytes may be Uint8Array.
    deposerModules(lot) {
      const texte = JSON.stringify(lot, (_, v) => (v instanceof Uint8Array ? [...v] : v));
      const octets = new TextEncoder().encode(texte);
      for (let i = 0; i < octets.length; i += TAILLE_MORCEAU) {
        const fin = i + TAILLE_MORCEAU;
        const bornes = (i === 0 ? PREMIER : 0) | (fin >= octets.length ? DERNIER : 0);
        e.modules.deposer(Uint8Array.of(bornes, ...octets.subarray(i, fin)));
      }
    },
    // Those that were not read, once the engine has said that what runs is over.
    annulerModules() {
      e.modules.annuler();
    },
    // What is typed for the program, as its sys.stdin gives it.
    taper(texte) {
      const saisi = new TextEncoder().encode(texte);
      for (let i = 0; i < saisi.length; i += TAILLE_FRAPPE) {
        e.clavier.deposer(saisi.slice(i, i + TAILLE_FRAPPE));
      }
    },

    // nom: one of BOUTONS, or the button of a Jacdac module ('KeycapButton1',
    // 'RotaryButton2'). Nothing happens when it is already so.
    appuyer: (nom) => changerBouton(nom, true),
    relacher: (nom) => changerBouton(nom, false),

    // capteur: 'temperature' (°C), 'humidite' (%), 'pression' (hPa), 'cap', 'tangage' or
    // 'roulis' (degrees), 'aimant' (µT) (mouvement.mjs)... 'tensionP2' (V) and 'masseP1'
    // (1 wired to GND, 0 not) for the pins of the edge connector, 'masseP24' for a pad,
    // 'filP14P15' (1 or 0).
    // A change of the attitude stops the board that turns: the pupil holds it again.
    regler(capteur, valeur) {
      ecrireReglage(e, capteur, valeur);
      if (ATTITUDE.includes(capteur)) ecrireReglage(e, 'tourner', -Infinity);
    },
    // action: 'secousse', 'chute' or 'tourner', which starts now.
    declencher(action) {
      ecrireReglage(e, action, horloge());
    },
    reglage: (capteur) => lireReglage(e, capteur),

    // The image, 240 rows of 120 bytes: two pixels a byte, the left one in the high
    // bits, each an index in PALETTE (palette.mjs). null when it is the one read last,
    // or when the engine is writing it: the next call has it.
    lireImage() {
      const lue = e.image.lire(0, imageLue);
      if (!lue) return null;
      imageLue = lue.version;
      return lue.octets;
    },

    // The pins of the edge connector that the program uses, by their name ('P2'), in the
    // order of BORD: { entrees, analogiques, signaux }; signaux: [{ broche, frequence,
    // rapport }], frequence in Hz, rapport from 0 to 1. maintenant: the time of the page.
    lireBroches(maintenant = horloge()) {
      const marquees = (bits) => BORD.filter((_, rang) => bits & (1 << rang));
      const signaux = [];
      BORD.forEach((broche, rang) => {
        const [frequence, rapport, jusqua] = e.signaux.vue.subarray(PAR_SIGNAL * rang);
        if (frequence > 0 && maintenant < jusqua) signaux.push({ broche, frequence, rapport });
      });
      return { entrees: marquees(e.entrees.lire()), analogiques: marquees(e.lues.lire()), signaux };
    },

    // The Jacdac modules of the program, in the order of EMPLACEMENTS: [{ cle, genre, nom,
    // branche, identifie (it blinks), anneau ({ pixels, luminosite } for a RGB Ring) }].
    // maintenant: the time of the page.
    lireJacdac(maintenant = horloge()) {
      const presents = e.jacdac.lire();
      const debranches = e.debranches.lire();
      const emplacements = EMPLACEMENTS.filter((_, rang) => presents & (1 << rang));
      const noms = nomsDesModules(emplacements.map(({ cle }) => cle));
      const modules = emplacements.map(({ cle, genre }) => {
        const rang = rangJacdac(cle);
        const module = {
          cle,
          genre,
          nom: noms[cle],
          branche: !(debranches & (1 << rang)),
          identifie: maintenant < e.identifies.vue[rang],
        };
        if (genre === 'RgbRing') {
          const debut = PAR_ANNEAU * ANNEAUX.indexOf(cle);
          const anneau = e.anneaux.vue.slice(debut, debut + PAR_ANNEAU);
          module.anneau = { pixels: [...anneau.subarray(0, 24)], luminosite: anneau[24] };
        }
        return module;
      });
      return { modules };
    },
    // cle: of EMPLACEMENTS; plugged (branche true) or not.
    brancherJacdac(cle, branche) {
      const bit = 1 << rangJacdac(cle);
      if (branche) e.debranches.baisser(bit);
      else e.debranches.lever(bit);
    },

    // The page plays the sound of the buzzer, or is muted, as at first.
    ecouter(oui) {
      e.ecoute.ecrire(oui ? 1 : 0);
    },
    // The notes of the buzzer since the last call, in their order: [{ debut, hz, fin }], as
    // noter() of the engine writes them; the last ones only when there were too many.
    lireNotes() {
      return e.notes.lire().map(([debut, hz, fin]) => ({ debut, hz, fin }));
    },

    // The I2C exchanges that the engine has not sent yet, for creerReception() (retenus.mjs).
    lireRetenus: () => e.retenus.lire(),
    // The SPI ones.
    lireRetenusSpi: () => e.retenusSpi.lire(),

    // { rouge, vert, bleu }: lit or not.
    lireLed() {
      const bits = e.led.lire();
      return { rouge: !!(bits & 1), vert: !!(bits & 2), bleu: !!(bits & 4) };
    },

    // texte: the text of a message "sortie", once it is displayed. Without it, the
    // program waits after LIMITE_NON_AFFICHE characters.
    accuser(texte) {
      e.affiches.ajouter(texte.length);
    },
  };
}

// The side of the engine, in a thread that may wait.
export function coteMoteur(tampon) {
  const e = ECHANGES.ouvrir(tampon);
  const voisinsLus = new Int32Array(NB_VOISINS);
  const sansSignal = new Int32Array(new SharedArrayBuffer(4));
  let envoyes = e.affiches.lire();
  let tenus = 0; // the buttons as the engine knows them
  let vu = 0; // the signal when the board last looked at the page
  const decodeur = new TextDecoder();
  let morceaux = ''; // of a batch, not all there yet

  const changer = (rang, appuye, temps) => {
    tenus ^= 1 << rang;
    return { bouton: TOUCHES[rang], appuye, temps };
  };

  return {
    // A program starts: ECHANGES says what it forgets (black screen, LED off…). Gives the
    // buttons already held, whose former changes are forgotten.
    demarrer() {
      e.$commencer();
      e.deborde.ecrire(0);
      e.boutons.vider();
      // Messages for the program before.
      e.liens.vider();
      // After the queue: a change made meanwhile is in one or in both, never in none.
      tenus = e.tenus.lire();
      return TOUCHES.filter((_, rang) => tenus & (1 << rang));
    },

    // The next change of a button, not later than avant, as { bouton, appuye, temps };
    // null without one. maintenant: the time of the engine, by which every change that
    // is already there took place: the clock of the page may be a few ms ahead.
    changement(avant, maintenant = Infinity) {
      for (let premier; (premier = e.boutons.premier());) {
        const [code, heure] = premier;
        const temps = Math.min(heure, maintenant);
        if (temps > avant) return null;
        e.boutons.retirer();
        const rang = code >> 1;
        const appuye = !!(code & 1);
        if (!!(tenus & (1 << rang)) !== appuye) return changer(rang, appuye, temps);
      }
      // The queue was too short: the buttons whose last change did not fit in it.
      if (e.deborde.echanger(0)) {
        const ecart = tenus ^ e.tenus.lire();
        const rang = TOUCHES.findIndex((_, i) => ecart & (1 << i));
        if (rang >= 0) {
          e.deborde.ecrire(1); // perhaps not the only one
          return changer(rang, !(tenus & (1 << rang)), Math.min(avant, maintenant));
        }
      }
      return null;
    },

    reglage: (capteur) => lireReglage(e, capteur),

    // Whether the page has asked for a KeyboardInterrupt since the last call.
    interrompu: () => e.interruption.echanger(0) === 1,

    // Step by step: whether the page has asked for a pause since the last call.
    pauseDemandee: () => e.pause.lire() === 1 && e.pause.echanger(0) === 1,
    // Waits for the order of the page: 'etape', 'continuer', or 'arret' once it has asked to
    // stop, which this takes as interrompu() does.
    attendreOrdre() {
      for (;;) {
        const signal = e.$signal.numero();
        if (e.interruption.echanger(0) === 1) return 'arret';
        const ordre = e.ordre.echanger(0);
        if (ordre) return ORDRES[ordre - 1];
        e.$signal.attendre(signal);
      }
    },

    // The address of the board, 6 bytes.
    adresse: () => e.adresse.vue.slice(),
    // The program turns the radio on.
    radio() {
      e.radio.ecrire(1);
    },
    // The other boards whose slot changed since the last call: [{ adresse, distance, etat }],
    // as voisin() of the page writes them; etat null before the board advertised once.
    voisins() {
      const changes = [];
      for (let rang = 0; rang < NB_VOISINS; rang++) {
        const lu = e.voisins.lire(rang, voisinsLus[rang]);
        if (!lu) continue;
        voisinsLus[rang] = lu.version;
        const zone = lu.octets;
        const [depuis, intervalle, distance] = lu.nombres;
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
      }
      return changes;
    },

    // The messages of the connections that came since the last call, in their order:
    // [{ adresse, message }] (liaison.mjs).
    messages: () => e.liens.lireTout().map(decoder),
    // After messages(): the page has others that did not fit, to ask for (deposerTout()).
    // True once for each time that it keeps some.
    placeAttendue: () => e.liens.attendus() || e.modules.attendus(),
    // The batches of the modules of the page since the last call, each one whole
    // (modulesExternes.mjs); their bytes are arrays. Often called: without any, nothing is made.
    lotsModules() {
      if (e.modules.vide()) return AUCUN;
      const lots = [];
      for (const morceau of e.modules.lireTout()) {
        // The former one may have been taken back halfway.
        if (morceau[0] & PREMIER) morceaux = '';
        // Never inside a character: a batch has no text but keys.
        morceaux += decodeur.decode(morceau.subarray(1));
        if (morceau[0] & DERNIER) lots.push(JSON.parse(morceaux));
      }
      return lots;
    },

    // What was typed since the last call: Uint8Array, one after the other. Then whether the
    // page has more, to ask for (deposerTout()).
    frappes: () => e.clavier.lireTout(),
    frappesAttendues: () => e.clavier.attendus(),

    // The Jacdac modules of the program: keys of EMPLACEMENTS.
    jacdac(cles) {
      e.jacdac.ecrire(cles.reduce((bits, cle) => bits | (1 << rangJacdac(cle)), 0));
    },
    // What the page sets for a module: { branche, valeur }, its cursor (%) or the position
    // of a Rotary Button (clicks).
    moduleJacdac(cle) {
      return {
        branche: !(e.debranches.lire() & (1 << rangJacdac(cle))),
        valeur: CAPTEURS.includes(cle) ? lireReglage(e, cle) : 0,
      };
    },
    // A RGB Ring shows pixels (24 bytes) at luminosite (u0.8).
    anneau(cle, pixels, luminosite) {
      const debut = PAR_ANNEAU * ANNEAUX.indexOf(cle);
      e.anneaux.poser([...pixels.subarray(0, 24), luminosite], debut);
    },
    // A module blinks until jusqua, a time of the page.
    identifier(cle, jusqua) {
      e.identifies.poser([jusqua], rangJacdac(cle));
    },

    // The board looks at the page: before it reads anything of it, so that a change made
    // meanwhile still wakes up attendre().
    regarder() {
      vu = e.$signal.numero();
    },

    // lignes: whole rows of the image, from the row y.
    montrer(lignes, y) {
      e.image.ecrire(0, (_, image) => image.set(lignes, y * OCTETS_PAR_LIGNE));
    },
    // rang: of a pin in BORD. It is an input, or not any more.
    entree(rang, oui) {
      if (oui) e.entrees.lever(1 << rang);
      else e.entrees.baisser(1 << rang);
    },
    // The program reads it with machine.ADC.
    analogique(rang) {
      e.lues.lever(1 << rang);
    },
    // Its signal: frequence in Hz (0: none), rapport from 0 to 1, jusqua: the time of the
    // page until which it holds (Infinity: until the next change).
    signal(rang, frequence, rapport = 0, jusqua = Infinity) {
      e.signaux.poser([frequence, rapport, jusqua], PAR_SIGNAL * rang);
    },

    // The buzzer plays hz (0: silence) from debut to fin, times of the page, or until the next
    // note. True: the page does not know yet that there are notes to read (lireNotes()).
    noter(debut, hz, fin) {
      return e.notes.ecrire([debut, hz, fin]);
    },
    // The page plays the sound of the buzzer.
    ecoute: () => e.ecoute.lire() === 1,

    // { ajouter(octets), oublier(numero) }: the I2C exchanges not sent yet (retenus.mjs).
    retenus: e.retenus,
    retenusSpi: e.retenusSpi, // the SPI ones (journalSpi.mjs)

    // bits: 1 red, 2 green, 4 blue.
    allumer(bits) {
      e.led.ecrire(bits);
    },

    // Waits ms milliseconds at most, less when the page has something new since the last
    // regarder(), and not at all while a change has not been read; reveil false:
    // whatever the page does.
    attendre(ms, reveil = true) {
      if (!reveil) Atomics.wait(sansSignal, 0, 0, ms);
      else if (e.boutons.vide()) {
        e.$signal.attendre(vu, ms);
      }
    },

    // texte was sent to the page: waits while too much of it is not displayed.
    envoye(texte) {
      envoyes = (envoyes + texte.length) | 0;
      for (;;) {
        const signal = e.$signal.numero();
        if (((envoyes - e.affiches.lire()) | 0) <= LIMITE_NON_AFFICHE) return;
        e.$signal.attendre(signal);
      }
    },
  };
}
