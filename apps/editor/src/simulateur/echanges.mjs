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

// The three queues below: one side writes, the other reads, and each has its counter, which only
// it changes and which wraps. places, taille: a power of two, so that the counters may wrap.
const COMPTEURS = { ecrits: ['mots', 1], lus: ['mots', 1] };

function verifier(places) {
  if ((places & (places - 1)) !== 0) throw new Error(`a queue of ${places}: not a power of two`);
  return places;
}

// Changes, each one n numbers. A full queue refuses the new one.
export const file = ({ places, nombres: n }, options) => ({
  ...{ vie: 'moteur', ...options },
  zones: { ...COMPTEURS, places: ['nombres', n * verifier(places)] },
  ouvrir({ ecrits, lus, places: zone }, prevenir) {
    const debut = (compteur) => n * (compteur & (places - 1));
    const vide = () => Atomics.load(lus, 0) === Atomics.load(ecrits, 0);
    return {
      // Of the side that writes. False when there is no room.
      deposer(valeurs) {
        const rang = Atomics.load(ecrits, 0);
        if (((rang - Atomics.load(lus, 0)) | 0) >= places) return false;
        zone.set(valeurs, debut(rang));
        Atomics.store(ecrits, 0, (rang + 1) | 0);
        prevenir();
        return true;
      },
      // Of the side that reads.
      vide,
      // The oldest one, which stays until retirer(); null without one.
      premier() {
        if (vide()) return null;
        const rang = debut(Atomics.load(lus, 0));
        return [...zone.subarray(rang, rang + n)];
      },
      retirer() {
        Atomics.add(lus, 0, 1);
      },
      vider() {
        Atomics.store(lus, 0, Atomics.load(ecrits, 0));
      },
    };
  },
});

// Messages of any length up to taille - 2 bytes, none of which is lost: those that do not fit
// wait on the side that writes, until the other one has made room and asks for them.
export const messages = (taille, options) => ({
  ...{ vie: 'moteur', ...options },
  // attendus: 1 when some of them wait.
  zones: { ...COMPTEURS, attendus: ['mots', 1], trames: ['octets', verifier(taille)] },
  ouvrir({ ecrits, lus, attendus, trames }, prevenir) {
    const enAttente = [];
    // After its length, 2 bytes: false when there is no room.
    function deposerUn(trame) {
      const debut = Atomics.load(ecrits, 0);
      const occupes = (debut - Atomics.load(lus, 0)) | 0;
      if (occupes + 2 + trame.length > taille) return false;
      const mettre = (rang, octet) => (trames[(debut + rang) & (taille - 1)] = octet);
      mettre(0, trame.length >> 8);
      mettre(1, trame.length & 0xff);
      trame.forEach((octet, i) => mettre(2 + i, octet));
      Atomics.store(ecrits, 0, (debut + 2 + trame.length) | 0);
      prevenir();
      return true;
    }
    const essayer = () => {
      while (enAttente.length > 0 && deposerUn(enAttente[0])) enAttente.shift();
    };
    // Of the side that writes: those that wait, once the other side has asked for them.
    function deposerTout() {
      essayer();
      if (enAttente.length === 0) return;
      // Then again: the reader tells the room that it makes after it has seen attendus, not
      // that of just before.
      Atomics.store(attendus, 0, 1);
      essayer();
    }
    return {
      deposer(trame) {
        enAttente.push(trame);
        deposerTout();
      },
      deposerTout,
      // Takes back all that was not read, while the other side reads nothing.
      annuler() {
        enAttente.length = 0;
        Atomics.store(attendus, 0, 0);
        Atomics.store(ecrits, 0, Atomics.load(lus, 0));
      },
      // Of the side that reads.
      vide: () => Atomics.load(lus, 0) === Atomics.load(ecrits, 0),
      // All of them, in their order.
      lireTout() {
        const recus = [];
        let debut = Atomics.load(lus, 0);
        const fin = Atomics.load(ecrits, 0);
        const octet = (rang) => trames[(debut + rang) & (taille - 1)];
        while (debut !== fin) {
          const longueur = (octet(0) << 8) | octet(1);
          recus.push(Uint8Array.from({ length: longueur }, (_, i) => octet(2 + i)));
          debut = (debut + 2 + longueur) | 0;
        }
        if (recus.length > 0) Atomics.store(lus, 0, debut);
        return recus;
      },
      // After lireTout(): others wait, to ask for. True once for each time.
      attendus: () => Atomics.exchange(attendus, 0, 0) === 1,
      vider() {
        Atomics.store(lus, 0, Atomics.load(ecrits, 0));
      },
    };
  },
});

// The last ones of a series, each one n numbers: the side that writes never waits, and writes
// over the oldest ones when the other one is late.
export const derniers = ({ places, nombres: n }, options) => ({
  ...{ vie: 'moteur', ...options },
  // dits: 1 when the reader has been told that there are some, and has not read them yet.
  zones: { ecrits: ['mots', 1], dits: ['mots', 1], places: ['nombres', n * verifier(places)] },
  ouvrir({ ecrits, dits, places: zone }, prevenir) {
    let lus = 0; // of the side that reads, which has a new handle for each engine
    return {
      // True: the reader does not know yet that there are some.
      ecrire(valeurs) {
        const rang = Atomics.load(ecrits, 0);
        zone.set(valeurs, n * (rang & (places - 1)));
        Atomics.store(ecrits, 0, (rang + 1) | 0);
        prevenir();
        return Atomics.exchange(dits, 0, 1) === 0;
      },
      // Those since the last call, in their order.
      lire() {
        // Before the counter: one that comes meanwhile is told again.
        Atomics.store(dits, 0, 0);
        const fin = Atomics.load(ecrits, 0);
        const nombre = Math.min((fin - lus) | 0, places);
        const recus = Array.from({ length: nombre }, (_, i) => {
          const debut = n * ((fin - nombre + i) & (places - 1));
          return [...zone.subarray(debut, debut + n)];
        });
        lus = fin;
        // The oldest ones may have been written over, and the next one be half written.
        const ajoutes = (Atomics.load(ecrits, 0) - fin) | 0;
        return recus.slice(Math.max(0, nombre + ajoutes + 1 - places));
      },
    };
  },
});

// What the engine has not sent yet, for the page to read when it wants, even while the engine
// computes: bytes added one after the other, until all are forgotten. taille: how many fit.
export const enCours = ({ taille }, options) => ({
  ...{ vie: 'moteur', ...options },
  // version: odd while the bytes are being forgotten. avant: a number that goes with them.
  zones: {
    version: ['mots', 1],
    avant: ['mots', 1],
    ecrits: ['mots', 1],
    zone: ['octets', taille],
  },
  ouvrir: ({ version, avant, ecrits, zone }) => ({
    // Of the side that writes. False when there is no room.
    ajouter(octets) {
      const debut = ecrits[0];
      if (debut + octets.length > taille) return false;
      zone.set(octets, debut);
      Atomics.store(ecrits, 0, debut + octets.length);
      return true;
    },
    oublier(numero) {
      Atomics.add(version, 0, 1);
      Atomics.store(avant, 0, numero);
      Atomics.store(ecrits, 0, 0);
      Atomics.add(version, 0, 1);
    },
    // Of the side that reads: { version, avant, octets }, a copy; null while they are being
    // forgotten.
    lire() {
      const lue = Atomics.load(version, 0);
      if (lue & 1) return null;
      const numero = Atomics.load(avant, 0);
      const octets = zone.slice(0, Atomics.load(ecrits, 0));
      return Atomics.load(version, 0) === lue ? { version: lue, avant: numero, octets } : null;
    },
  }),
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
