// The exchanges between the page and the engine, in the buffer that they share: each one is
// declared once (memoire.mjs), with its kind, its life and whether it wakes the engine. Its
// place, what the next engine finds and what a new program forgets come from there.
//
// The life of an exchange (vie):
//   'session'    every engine finds it, and a program that starts changes nothing
//   'programme'  it says something of the program that runs: the page still shows it once the
//                program is over, and it is back to zero when the next one starts
//   'moteur'     back to zero with each engine
// reveil: true when what the page writes there wakes up an engine that waits.
//
// Each kind says how its two sides agree. Two threads share this memory: a kind is proved once
// here, not at each exchange.

const TYPES = { mots: Int32Array, nombres: Float64Array, octets: Uint8Array };
const VIES = ['session', 'programme', 'moteur'];

// A word: an integer of 32 bits, always read and written whole.
export const mot = (vie, options) => ({
  ...{ vie, ...options },
  zones: { v: ['mots', 1] },
  ouvrir({ v }, prevenir) {
    const puis = (valeur) => {
      prevenir();
      return valeur;
    };
    return {
      lire: () => Atomics.load(v, 0),
      ecrire: (valeur) => puis(Atomics.store(v, 0, valeur)),
      ajouter: (n) => puis(Atomics.add(v, 0, n)),
      // Gives the former value.
      echanger: (valeur) => puis(Atomics.exchange(v, 0, valeur)),
      lever: (bits) => puis(Atomics.or(v, 0, bits)),
      baisser: (bits) => puis(Atomics.and(v, 0, ~bits)),
    };
  },
});

// An array, each element of which stands alone: a reader may see a change before another one.
// vue: to read it; poser(): to write in it.
const tableau = (type) => (taille, vie, options) => ({
  ...{ vie, ...options },
  zones: { vue: [type, taille] },
  ouvrir: ({ vue }, prevenir) => ({
    vue,
    poser(valeurs, rang = 0) {
      vue.set(valeurs, rang);
      prevenir();
    },
  }),
});
export const mots = tableau('mots');
export const nombres = tableau('nombres');
export const octets = tableau('octets');

// Snapshots: places of numbers and bytes, each read whole or not at all. One side writes; the
// version of a place is odd while it does, 0 when nothing was ever written there.
const ESSAIS = 3;
export const instantanes = ({ places = 1, nombres: n = 0, octets: o = 0 }, vie, options) => ({
  ...{ vie, ...options },
  zones: {
    versions: ['mots', places],
    nombres: ['nombres', n * places],
    octets: ['octets', o * places],
  },
  ouvrir({ versions, ...zones }, prevenir) {
    const zoneDe = (place) => [
      zones.nombres.subarray(n * place, n * (place + 1)),
      zones.octets.subarray(o * place, o * (place + 1)),
    ];
    return {
      places,
      vide: (place) => Atomics.load(versions, place) === 0,
      // Of the side that writes: its own numbers and bytes.
      zoneDe,
      // ecrire(numbers, bytes) changes them.
      ecrire(place, ecrire) {
        Atomics.add(versions, place, 1);
        ecrire(...zoneDe(place));
        Atomics.add(versions, place, 1);
        prevenir();
      },
      // derniere: the version read last. Gives { version, nombres, octets }, copies; null when
      // nothing changed since, or when it is being written: the next call has it.
      lire(place, derniere) {
        for (let essai = 0; essai < ESSAIS; essai++) {
          const version = Atomics.load(versions, place);
          if (version === derniere) return null;
          if (version & 1) continue;
          const [ns, os] = zoneDe(place).map((zone) => zone.slice());
          if (Atomics.load(versions, place) === version)
            return { version, nombres: ns, octets: os };
        }
        return null;
      },
    };
  },
  // Even: an engine stopped while it wrote left an odd version.
  reprendre({ versions, ...zones }, avant) {
    for (const nom of Object.keys(zones)) zones[nom].set(avant[nom]);
    for (let place = 0; place < places; place++) {
      const version = Atomics.load(avant.versions, place);
      Atomics.store(versions, place, (version + (version & 1)) | 0);
    }
  },
  commencer(poignee) {
    for (let place = 0; place < places; place++) {
      poignee.ecrire(place, (ns, os) => {
        ns.fill(0);
        os.fill(0);
      });
    }
  },
});

function reprendreZones(vues, avant) {
  for (const [nom, vue] of Object.entries(vues)) {
    if (!(vue instanceof Int32Array)) vue.set(avant[nom]);
    else vue.forEach((_, i) => Atomics.store(vue, i, Atomics.load(avant[nom], i)));
  }
}

function viderZones(vues) {
  for (const vue of Object.values(vues)) {
    if (!(vue instanceof Int32Array)) vue.fill(0);
    else vue.forEach((_, i) => Atomics.store(vue, i, 0));
  }
}

// declarations: { name: mot('session'), … }. Gives { taille (bytes), ouvrir(tampon, { page }) },
// which gives what one side sees:
//   the exchanges, by their name (see each kind);
//   $signal: { numero(), attendre(numero, ms) }: it grows each time the page wakes up the
//     engine, which waits, ms milliseconds at most, for another number than the one it saw;
//   $reprendre(avant): of the page, for a new engine: what the exchanges of the former one,
//     avant, leave to it;
//   $commencer(): of the engine, when a program starts.
export function disposer(declarations) {
  const entrees = Object.entries(declarations);
  const places = {};
  let taille = 8; // the signal, alone in its 8 bytes
  for (const [nom, { vie, zones }] of entrees) {
    if (!VIES.includes(vie)) throw new Error(`exchange ${nom}: unknown life ${vie}`);
    places[nom] = {};
    for (const [zone, [type, n]] of Object.entries(zones)) {
      places[nom][zone] = (tampon) => new TYPES[type](tampon, places[nom][zone].debut, n);
      places[nom][zone].debut = taille;
      taille += 8 * Math.ceil((n * TYPES[type].BYTES_PER_ELEMENT) / 8);
    }
  }

  function ouvrir(tampon, { page = false } = {}) {
    const signal = new Int32Array(tampon, 0, 1);
    const reveiller = () => {
      Atomics.add(signal, 0, 1);
      Atomics.notify(signal, 0);
    };
    const vues = {};
    const echanges = {};
    for (const [nom, { reveil, ouvrir: ouvrirEchange }] of entrees) {
      vues[nom] = Object.fromEntries(
        Object.entries(places[nom]).map(([zone, vueDe]) => [zone, vueDe(tampon)]),
      );
      echanges[nom] = ouvrirEchange(vues[nom], page && reveil ? reveiller : () => {});
    }
    return {
      ...echanges,
      $tampon: tampon,
      $vues: vues,
      $signal: {
        numero: () => Atomics.load(signal, 0),
        attendre: (numero, ms) => Atomics.wait(signal, 0, numero, ms),
      },
      $reprendre(avant) {
        for (const [nom, { vie, reprendre = reprendreZones }] of entrees) {
          if (vie !== 'moteur') reprendre(vues[nom], avant.$vues[nom]);
        }
      },
      $commencer() {
        for (const [nom, { vie, commencer }] of entrees) {
          if (vie !== 'programme') continue;
          if (commencer) commencer(echanges[nom]);
          else viderZones(vues[nom]);
        }
      },
    };
  }

  return { taille, ouvrir };
}
