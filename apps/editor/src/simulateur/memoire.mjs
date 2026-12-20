// The memory that the page and the engine share: one SharedArrayBuffer, whose
// layout is known here only. The page holds creerMemoire(); the worker builds
// coteMoteur() from the buffer that it receives.

// Signal: grows each time the page has something for an engine that waits.
const SIGNAL = 0;
// Image: its number, odd while the engine writes it.
const IMAGE = 1;
const LED = 2;
// Characters of output that the page has displayed (the counter wraps).
const AFFICHES = 3;
const NB_ENTIERS = 4;

const DEFAUTS = { temperature: 21.5, humidite: 45, pression: 1013 };
const CAPTEURS = Object.keys(DEFAUTS);

export const LARGEUR = 240;
export const HAUTEUR = 240;
const OCTETS_PAR_LIGNE = LARGEUR / 2;
const TAILLE_IMAGE = OCTETS_PAR_LIGNE * HAUTEUR;

const DEBUT_REGLAGES = 8 * Math.ceil((4 * NB_ENTIERS) / 8);
const DEBUT_IMAGE = DEBUT_REGLAGES + 8 * CAPTEURS.length;
const TAILLE = DEBUT_IMAGE + TAILLE_IMAGE;

// Beyond this output not yet displayed, the program waits for the page.
export const LIMITE_NON_AFFICHE = 256 * 1024;

const ESSAIS_IMAGE = 3;

// The time of the page and of the worker, in milliseconds: the same for both.
export const horlogeCommune = () => performance.timeOrigin + performance.now();

const vuesDe = (tampon) => ({
  entiers: new Int32Array(tampon, 0, NB_ENTIERS),
  reglages: new Float64Array(tampon, DEBUT_REGLAGES, CAPTEURS.length),
  image: new Uint8Array(tampon, DEBUT_IMAGE, TAILLE_IMAGE),
});

function rangDe(liste, nom) {
  const rang = liste.indexOf(nom);
  if (rang < 0) throw new Error(`simulator: unknown name ${JSON.stringify(nom)}`);
  return rang;
}

// The side of the page. The buffer serves one engine: renouveler() before the next.
export function creerMemoire() {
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

  return {
    // What the worker receives.
    get tampon() {
      return vues.entiers.buffer;
    },

    // A new buffer for the next engine, that the former one cannot write to. The
    // settings, the image and the LED stay as they are until the next program starts.
    renouveler() {
      const avant = vues;
      nouveau();
      vues.reglages.set(avant.reglages);
      vues.image.set(avant.image);
      // Even: an engine stopped while it wrote the image left an odd number.
      const numero = Atomics.load(avant.entiers, IMAGE);
      Atomics.store(vues.entiers, IMAGE, (numero + (numero & 1)) | 0);
      Atomics.store(vues.entiers, LED, Atomics.load(avant.entiers, LED));
    },

    // capteur: 'temperature' (°C), 'humidite' (%) or 'pression' (hPa).
    regler(capteur, valeur) {
      vues.reglages[rangDe(CAPTEURS, capteur)] = valeur;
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
  const { entiers, reglages, image } = vuesDe(tampon);
  let envoyes = Atomics.load(entiers, AFFICHES);

  function ecrireImage(changer) {
    Atomics.add(entiers, IMAGE, 1);
    changer();
    Atomics.add(entiers, IMAGE, 1);
  }

  return {
    // A program starts: black screen, LED off.
    demarrer() {
      ecrireImage(() => image.fill(0));
      Atomics.store(entiers, LED, 0);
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

    // Waits ms milliseconds at most, less when the page has something new.
    attendre(ms) {
      Atomics.wait(entiers, SIGNAL, Atomics.load(entiers, SIGNAL), ms);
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
