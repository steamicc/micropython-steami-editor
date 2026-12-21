// The memory that the page and the engine share: one SharedArrayBuffer, whose
// layout is known here only. The page holds creerMemoire(); the worker builds
// coteMoteur() from the buffer that it receives. Nothing is allocated on import: a page
// that is not isolated has no SharedArrayBuffer, and imports this file too.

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
const DEBUT_FILE = 8; // rank of the button * 2, + 1 when it is pressed
const PLACES = 64;
const NB_ENTIERS = DEBUT_FILE + PLACES;

export const BOUTONS = Object.freeze(['A', 'B', 'MENU', 'UP', 'DOWN', 'LEFT', 'RIGHT']);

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
};
const CAPTEURS = Object.keys(DEFAUTS);

export const LARGEUR = 240;
export const HAUTEUR = 240;
const OCTETS_PAR_LIGNE = LARGEUR / 2;
const TAILLE_IMAGE = OCTETS_PAR_LIGNE * HAUTEUR;

const DEBUT_REGLAGES = 8 * Math.ceil((4 * NB_ENTIERS) / 8);
const DEBUT_HEURES = DEBUT_REGLAGES + 8 * CAPTEURS.length;
const DEBUT_IMAGE = DEBUT_HEURES + 8 * PLACES;
const TAILLE = DEBUT_IMAGE + TAILLE_IMAGE;

// Beyond this output not yet displayed, the program waits for the page.
export const LIMITE_NON_AFFICHE = 256 * 1024;

const ESSAIS_IMAGE = 3;

// The time of the page and of the worker, in milliseconds: the same for both.
export const horlogeCommune = () => performance.timeOrigin + performance.now();

const vuesDe = (tampon) => ({
  entiers: new Int32Array(tampon, 0, NB_ENTIERS),
  reglages: new Float64Array(tampon, DEBUT_REGLAGES, CAPTEURS.length),
  heures: new Float64Array(tampon, DEBUT_HEURES, PLACES),
  image: new Uint8Array(tampon, DEBUT_IMAGE, TAILLE_IMAGE),
});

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

  function nouveau() {
    vues = vuesDe(new SharedArrayBuffer(TAILLE));
  }
  nouveau();
  vues.reglages.set(Object.values(DEFAUTS));

  function reveiller() {
    Atomics.add(vues.entiers, SIGNAL, 1);
    Atomics.notify(vues.entiers, SIGNAL);
  }

  function changerBouton(nom, appuye) {
    const rang = rangDe(BOUTONS, nom);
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

  return {
    // What the worker receives.
    get tampon() {
      return vues.entiers.buffer;
    },

    // A new buffer for the next engine, that the former one cannot write to. The
    // settings, the held buttons, the image and the LED stay as they are until the next
    // program starts.
    renouveler() {
      const avant = vues;
      nouveau();
      vues.reglages.set(avant.reglages);
      vues.image.set(avant.image);
      // Even: an engine stopped while it wrote the image left an odd number.
      const numero = Atomics.load(avant.entiers, IMAGE);
      Atomics.store(vues.entiers, IMAGE, (numero + (numero & 1)) | 0);
      Atomics.store(vues.entiers, LED, Atomics.load(avant.entiers, LED));
      Atomics.store(vues.entiers, TENUS, Atomics.load(avant.entiers, TENUS));
    },

    // nom: one of BOUTONS. Nothing happens when it is already so.
    appuyer: (nom) => changerBouton(nom, true),
    relacher: (nom) => changerBouton(nom, false),

    // capteur: 'temperature' (°C), 'humidite' (%), 'pression' (hPa), 'cap', 'tangage' or
    // 'roulis' (degrees), 'aimant' (µT) (mouvement.mjs).
    // A change of the attitude stops the board that turns: the pupil holds it again.
    regler(capteur, valeur) {
      vues.reglages[rangDe(CAPTEURS, capteur)] = valeur;
      if (ATTITUDE.includes(capteur)) vues.reglages[rangDe(CAPTEURS, 'tourner')] = -Infinity;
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
  const { entiers, reglages, heures, image } = vuesDe(tampon);
  const sansSignal = new Int32Array(new SharedArrayBuffer(4));
  let envoyes = Atomics.load(entiers, AFFICHES);
  let tenus = 0; // the buttons as the engine knows them
  let vu = 0; // the signal when the changes were last looked at

  const changer = (rang, appuye, temps) => {
    tenus ^= 1 << rang;
    return { bouton: BOUTONS[rang], appuye, temps };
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
      Atomics.store(entiers, DEBORDE, 0);
      Atomics.store(entiers, LUS, Atomics.load(entiers, ECRITS));
      // After the queue: a change made meanwhile is in one or in both, never in none.
      tenus = Atomics.load(entiers, TENUS);
      return BOUTONS.filter((_, rang) => tenus & (1 << rang));
    },

    // The next change of a button, not later than avant, as { bouton, appuye, temps };
    // null without one. maintenant: the time of the engine, by which every change that
    // is already there took place: the clock of the page may be a few ms ahead.
    changement(avant, maintenant = Infinity) {
      vu = Atomics.load(entiers, SIGNAL);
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
        const rang = BOUTONS.findIndex((_, i) => ecart & (1 << i));
        if (rang >= 0) {
          Atomics.store(entiers, DEBORDE, 1); // perhaps not the only one
          return changer(rang, !(tenus & (1 << rang)), Math.min(avant, maintenant));
        }
      }
      return null;
    },

    reglage: (capteur) => reglages[rangDe(CAPTEURS, capteur)],

    // octets: whole rows of the image, from the row y.
    montrer(octets, y) {
      ecrireImage(() => image.set(octets, y * OCTETS_PAR_LIGNE));
    },
    // bits: 1 red, 2 green, 4 blue.
    allumer(bits) {
      Atomics.store(entiers, LED, bits);
    },

    // Waits ms milliseconds at most, less when the page has something new since the last
    // changement(), and not at all while a change has not been read; reveil false:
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
