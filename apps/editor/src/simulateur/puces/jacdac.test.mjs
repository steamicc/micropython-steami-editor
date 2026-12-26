import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPLACEMENTS, appareilDuKit, crc16, trame } from './jacdac.mjs';
import { creerLigne } from './ligneJacdac.mjs';

const CMD = 0x01;
const CLASSE = 0x04;
const BOUTON = 0x1473a263;
const ENCODEUR = 0x10fa29c9;
const POTENTIOMETRE = 0x1f274746;
const LED = 0x1609d4f0;

const u32 = (n) => [0, 8, 16, 24].map((d) => (n >>> d) & 0xff);
const lireU16 = (o) => o[0] | (o[1] << 8);
const lireU32 = (o) => (o[0] | (o[1] << 8) | (o[2] << 16) | (o[3] << 24)) >>> 0;

// The frames of what the board read: { flags, id, paquets: [{ index, commande, charge }] }.
function decoder(octets) {
  const trames = [];
  let i = 0;
  while (i < octets.length) {
    const fin = i + 12 + octets[i + 2];
    assert.equal(lireU16(octets.slice(i)), crc16(octets, i + 2, fin), 'crc');
    const paquets = [];
    for (let p = i + 12; p + 4 <= fin; p += (4 + octets[p] + 3) & ~3) {
      paquets.push({
        index: octets[p + 1],
        commande: lireU16(octets.slice(p + 2)),
        charge: [...octets.slice(p + 4, p + 4 + octets[p])],
      });
    }
    const id = [...octets.slice(i + 4, i + 12)];
    trames.push({ flags: octets[i + 3], id, paquets, crc: lireU16(octets.slice(i)) });
    i = fin;
  }
  return trames;
}

const LECTURE = 0x101;
const SERVICES = {
  RotaryButton: [ENCODEUR, BOUTON],
  Slider: [POTENTIOMETRE],
  RgbRing: [LED],
};

// A line with the modules of `cles`, at their places, as the page describes them (kitA/).
function ligne(cles) {
  let t = 0;
  const identifies = [];
  const l = creerLigne({ identifier: (cle) => identifies.push(cle), maintenant: () => t });
  for (const cle of cles) {
    const { genre } = EMPLACEMENTS.find((e) => e.cle === cle);
    const services = SERVICES[genre].map((classe) => ({
      ...{ classe, registres: [[LECTURE, [0, 0], false]] },
    }));
    l.poser({ cle, ...appareilDuKit(cle), produit: null, branche: true, services });
  }
  const lire = () => decoder(l.lire(1 << 20));
  return {
    l,
    identifies,
    lire,
    aller: (ms) => (t = ms),
    // Opens the line, then gives the first announces, at 600 ms.
    id() {
      l.ouvrir(1000000, 4096);
      t = 600;
      return lire();
    },
    envoyer(id, index, commande, charge = [], flags = CMD) {
      l.ecrire(trame(id, flags, [{ index, commande, charge }]));
    },
  };
}

const sansEcho = (trames) => trames.filter((f) => !(f.flags & CMD));

test('crc16 is the CCITT of Jacdac (0xFFFF, 0x1021)', () => {
  const octets = Uint8Array.from('123456789', (c) => c.charCodeAt(0));
  assert.equal(crc16(octets, 0, octets.length), 0x29b1);
});

test('a module announces every 500 ms, its restart counter climbs to 15 and stays', () => {
  const b = ligne(['Slider1']);
  b.l.ouvrir(1000000, 4096);
  b.aller(600);
  const [premiere] = b.lire();
  assert.equal(premiere.flags, 0);
  assert.deepEqual(premiere.paquets, [
    { index: 0, commande: 0, charge: [0x11, 0x03, 0, 0, ...u32(POTENTIOMETRE)] },
  ]);
  b.aller(1100);
  assert.equal(b.lire()[0].paquets[0].charge[0], 0x12);
  b.aller(20000);
  const dernieres = b.lire();
  assert.equal(dernieres.length, 38);
  assert.deepEqual(
    dernieres.slice(-2).map((f) => f.paquets[0].charge.slice(0, 2)),
    [
      [0x1f, 0x03],
      [0x1f, 0x03],
    ],
  );
});

test('the modules have distinct ids, in the order of their slots, and their services', () => {
  const b = ligne(['RotaryButton1', 'Slider1', 'Slider2', 'RgbRing1']);
  b.l.ouvrir(1000000, 4096);
  b.aller(600);
  const annonces = b.lire();
  assert.equal(annonces.length, 4);
  const services = (f) => {
    const c = f.paquets[0].charge;
    return Array.from({ length: (c.length - 4) / 4 }, (_, i) => lireU32(c.slice(4 + 4 * i)));
  };
  const parId = [...annonces].sort((a, b) => Buffer.compare(Buffer.from(a.id), Buffer.from(b.id)));
  assert.deepEqual(parId.map(services), [
    [ENCODEUR, BOUTON],
    [POTENTIOMETRE],
    [POTENTIOMETRE],
    [LED],
  ]);
  assert.equal(new Set(annonces.map((f) => f.id.join())).size, 4);
});

test('nothing is received before the line is open, nor once it is closed', () => {
  const b = ligne(['Slider1']);
  b.aller(1000);
  assert.equal(b.l.disponibles(), 0);
  b.l.ouvrir(1000000, 4096);
  assert.equal(b.l.disponibles(), 0, 'the announces of before are lost');
  b.aller(1600);
  assert.ok(b.l.disponibles() > 0);
  b.l.fermer();
  b.aller(5000);
  assert.equal(b.l.disponibles(), 0);
});

test('the board reads back what it writes, after the time of the bytes on the line', () => {
  const b = ligne([]);
  b.l.ouvrir(9600, 64);
  b.l.ecrire(Uint8Array.from('STeaMi', (c) => c.charCodeAt(0)));
  b.aller(6);
  assert.equal(b.l.disponibles(), 0);
  b.aller(7);
  assert.equal(String.fromCharCode(...b.l.lire(100)), 'STeaMi');
  assert.equal(b.l.disponibles(), 0);
});

test('what does not fit in the receive buffer is lost', () => {
  const b = ligne([]);
  b.l.ouvrir(1000000, 8);
  b.l.ecrire(Uint8Array.from({ length: 20 }, (_, i) => i));
  b.aller(1);
  assert.deepEqual([...b.l.lire(100)], [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('identify, a broadcast and a frame for another module', () => {
  const b = ligne(['Slider1']);
  const [{ id }] = b.id();
  b.aller(1000);
  b.lire();
  b.envoyer(id, 0, 0x81);
  assert.deepEqual(b.identifies, ['Slider1']);
  b.envoyer([0, 0, 0, 0, 0xaa, 0xaa, 0xaa, 0xaa], 0x3d, 0, [], CMD | CLASSE);
  b.envoyer([1, 2, 3, 4, 5, 6, 7, 8], 1, 0x1101);
  b.aller(1010);
  assert.deepEqual(sansEcho(b.lire()), []);
});

test('unplugged, a module is silent; plugged back, it restarts', () => {
  const b = ligne(['RgbRing1']);
  const [{ id }] = b.id();
  b.aller(1000);
  b.lire();
  b.l.brancher('RgbRing1', false);
  b.envoyer(id, 1, 0x1101);
  b.aller(3000);
  assert.deepEqual(sansEcho(b.lire()), []);
  b.l.brancher('RgbRing1', true);
  b.aller(3600);
  const [annonce] = sansEcho(b.lire());
  assert.equal(annonce.paquets[0].charge[0], 0x11);
});
