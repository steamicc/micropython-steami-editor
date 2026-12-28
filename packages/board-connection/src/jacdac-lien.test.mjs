import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PLACES_JACDAC,
  RECHERCHE_JACDAC_MS,
  SILENCE_JACDAC_MS,
  creerLienJacdac,
} from './jacdac-lien.mjs';

const [COMMUNE, ANCIENNE] = PLACES_JACDAC;
const NVIC_ISPR = 0xe000e200;
const LCD = 49;

// A board: its memory by words, and the interrupt of its program, which puts the next frame of its
// queue in the buffer. Its clock goes on with each wait of the link.
function creerCarte() {
  const mots = new Map();
  let t = 0;
  let panne = false;
  const interruptions = [];
  const programmes = new Map();
  const ecrireMot = (a, mot) => mots.set(a, mot >>> 0);
  const servir = (zone) => {
    const programme = programmes.get(zone);
    if (!programme || (mots.get(zone + 12) >>> 16) & 0xff) return;
    const trame = programme.file.shift();
    if (!trame) return;
    const octets = new Uint8Array((trame.length + 3) & ~3);
    octets.set(trame);
    new Uint32Array(octets.buffer).forEach((mot, i) => ecrireMot(zone + 12 + 4 * i, mot));
  };
  return {
    interruptions,
    maintenant: () => t,
    avancer: (ms) => (t += ms),
    enPanne: (oui) => (panne = oui),
    // A program with its buffer, that nobody has read yet.
    lancer(zone, place = COMMUNE, irq = LCD) {
      ecrireMot(place, zone);
      [0x786d444a, 0xb0a6c0e9, irq, 0xff << 16].forEach((mot, i) => ecrireMot(zone + 4 * i, mot));
      const programme = { file: [], vivant: true };
      programmes.set(zone, programme);
      return {
        envoyer(...trames) {
          programme.file.push(...trames);
          servir(zone);
        },
        // Its buffer stays in the RAM.
        finir: () => programmes.delete(zone),
      };
    },
    effacer: (a) => mots.delete(a),
    async acceder(fn) {
      if (panne) throw new Error('no board');
      return fn({
        lire: async (a, n) => Uint32Array.from({ length: n }, (_, i) => mots.get(a + 4 * i) ?? 0),
        async ecrire(a, liste) {
          if (a >= NVIC_ISPR) {
            interruptions.push([a, liste[0]]);
            for (const zone of programmes.keys()) servir(zone);
          } else liste.forEach((mot, i) => ecrireMot(a + 4 * i, mot));
        },
      });
    },
  };
}

// taille: of the packets, a multiple of 4; marque: a byte of the module, to tell the frames apart.
const trame = (marque, taille = 8) => {
  const octets = new Uint8Array(12 + taille).fill(marque);
  octets[2] = taille;
  return octets;
};

// Turns the link until fini() says so, or for a number of waits.
async function suivre(carte, fini, options = {}) {
  const vus = { trames: [], departs: 0, etats: [], pauses: [] };
  let lien;
  await new Promise((resoudre, rejeter) => {
    let tours = 0;
    lien = creerLienJacdac({
      acceder: carte.acceder,
      maintenant: carte.maintenant,
      surTrame: (octets) => vus.trames.push(octets),
      surDepart: () => vus.departs++,
      surEtat: (actif) => vus.etats.push(actif),
      async attendre(ms) {
        carte.avancer(ms);
        vus.pauses.push(ms);
        options.pendant?.(vus);
        if (fini(vus)) {
          lien.arreter();
          resoudre();
        } else if (++tours > 5000) {
          lien.arreter();
          rejeter(new Error('never'));
        }
      },
    });
    lien.demarrer();
  });
  return vus;
}

test('frames of a new program come in their order, long ones whole', async () => {
  const carte = creerCarte();
  const programme = carte.lancer(0x200300c4);
  const envoyees = [trame(1), trame(2, 240), trame(3, 48), trame(4, 4)];
  programme.envoyer(...envoyees);
  const { trames, departs, etats } = await suivre(carte, ({ trames: t }) => t.length === 4);
  assert.deepEqual(trames, envoyees);
  assert.equal(departs, 1);
  assert.deepEqual(etats, [true]);
});

test('each frame read frees its place and raises the interrupt of the program', async () => {
  const carte = creerCarte();
  carte.lancer(0x200300c4).envoyer(trame(1));
  await suivre(carte, ({ trames }) => trames.length === 1);
  assert.deepEqual(carte.interruptions, [
    [NVIC_ISPR + 4, 1 << 17],
    [NVIC_ISPR + 4, 1 << 17],
  ]);
});

test('the old place is read too, for the MakeCode programs', async () => {
  const carte = creerCarte();
  carte.lancer(0x20001000, ANCIENNE).envoyer(trame(1));
  const { trames } = await suivre(carte, ({ trames: t }) => t.length === 1);
  assert.equal(trames[0][4], 1);
});

test('without a buffer: said once, and searched once a second', async () => {
  const carte = creerCarte();
  const { etats, pauses } = await suivre(carte, ({ pauses: p }) => p.length === 3);
  assert.deepEqual(etats, [false]);
  assert.deepEqual(pauses, Array(3).fill(RECHERCHE_JACDAC_MS));
});

test('an address out of the RAM, or without the signature, is no buffer', async () => {
  for (const adresse of [0xffffffff, 0x200327fc, 0x200300c5, 0x10000000, 0x20001000]) {
    const carte = creerCarte();
    carte.lancer(adresse);
    if (adresse === 0x20001000) carte.effacer(adresse);
    const { etats } = await suivre(carte, ({ pauses }) => pauses.length === 1);
    assert.deepEqual(etats, [false], adresse.toString(16));
  }
});

test('what waited in the queue of a program already read is left out', async () => {
  const carte = creerCarte();
  const programme = carte.lancer(0x200300c4);
  await suivre(carte, ({ departs }) => departs === 1);
  // The page is closed: the buffer and the queue fill up.
  programme.envoyer(...Array.from({ length: 5 }, (_, i) => trame(i + 1)));
  let envoyee = false;
  const { trames, departs } = await suivre(carte, ({ trames: t }) => t.length > 0, {
    pendant() {
      if (!envoyee) programme.envoyer(trame(9));
      envoyee = true;
    },
  });
  assert.deepEqual(
    trames.map((octets) => octets[4]),
    [9],
  );
  assert.equal(departs, 0);
});

test('a line that never rests loses only the frames that may be old', async () => {
  const carte = creerCarte();
  const programme = carte.lancer(0x200300c4);
  await suivre(carte, ({ departs }) => departs === 1);
  programme.envoyer(...Array.from({ length: 14 }, (_, i) => trame(i + 1)));
  const { trames } = await suivre(carte, ({ trames: t }) => t.length === 3);
  assert.deepEqual(
    trames.map((octets) => octets[4]),
    [12, 13, 14],
  );
});

test('silence is said, and the buffer of a program that is gone hides no other one', async () => {
  const carte = creerCarte();
  const ancien = carte.lancer(0x200300c4);
  ancien.envoyer(trame(1));
  let nouveau = null;
  const vus = await suivre(carte, ({ trames }) => trames.length === 2, {
    pendant({ etats }) {
      if (etats.length < 2 || nouveau) return;
      assert.ok(carte.maintenant() >= SILENCE_JACDAC_MS);
      ancien.finir();
      nouveau = carte.lancer(0x20001000, ANCIENNE);
      nouveau.envoyer(trame(2));
    },
  });
  assert.deepEqual(vus.etats, [true, false, true]);
  assert.equal(vus.departs, 2);
});

test('an error keeps the buffer: a board that sleeps comes back', async () => {
  const carte = creerCarte();
  const programme = carte.lancer(0x200300c4);
  programme.envoyer(trame(1));
  let reste = 4;
  const { trames, etats } = await suivre(carte, ({ trames: t }) => t.length === 2, {
    pendant({ trames: t }) {
      if (t.length !== 1 || reste < 0) return;
      carte.enPanne(reste > 0);
      if (reste-- === 0) programme.envoyer(trame(2));
    },
  });
  assert.equal(trames.length, 2);
  assert.deepEqual(etats, [true]);
});

test('a board that no longer answers is said silent', async () => {
  const carte = creerCarte();
  carte.lancer(0x200300c4).envoyer(trame(1));
  const { etats } = await suivre(carte, ({ etats: e }) => e.length === 2, {
    pendant: ({ trames }) => carte.enPanne(trames.length === 1),
  });
  assert.deepEqual(etats, [true, false]);
});

test('stopped, it reads nothing more, even what was under way', async () => {
  const carte = creerCarte();
  carte.lancer(0x200300c4).envoyer(trame(1));
  let acces = 0;
  const trames = [];
  const lien = creerLienJacdac({
    acceder(fn) {
      acces++;
      return carte.acceder(fn);
    },
    surTrame: (octets) => trames.push(octets),
    attendre: () => new Promise((resoudre) => setImmediate(resoudre)),
  });
  lien.demarrer();
  lien.arreter();
  await new Promise((resoudre) => setTimeout(resoudre, 20));
  assert.equal(acces, 1);
  assert.deepEqual(trames, []);
});
