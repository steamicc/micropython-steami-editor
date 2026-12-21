import assert from 'node:assert/strict';
import test from 'node:test';
import { crc16, creerLigneJacdac, trame } from './jacdac.mjs';

const CMD = 0x01;
const ACK = 0x02;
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

// A line with the modules of `cles`, set by `reglages` (key -> { branche, valeur }).
function ligne(cles, { depart = 0 } = {}) {
  let t = depart;
  const reglages = {};
  const anneaux = [];
  const identifies = [];
  for (const cle of cles) reglages[cle] = { branche: true, valeur: 0 };
  const l = creerLigneJacdac({
    modules: cles,
    lire: (cle) => reglages[cle],
    anneau: (cle, pixels, luminosite) => anneaux.push({ cle, pixels: [...pixels], luminosite }),
    identifier: (cle) => identifies.push(cle),
    maintenant: () => t,
  });
  const lire = () => decoder(l.lire(1 << 20));
  return {
    l,
    reglages,
    anneaux,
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

test('a get of the slider: its position in steps of 8 bits', () => {
  const b = ligne(['Slider1']);
  const [annonce] = b.id();
  b.aller(1000);
  b.lire();
  b.reglages.Slider1.valeur = 50;
  b.envoyer(annonce.id, 1, 0x1101);
  b.aller(1010);
  const [reponse] = sansEcho(b.lire());
  assert.deepEqual(reponse.id, annonce.id);
  assert.deepEqual(reponse.paquets, [{ index: 1, commande: 0x1101, charge: [0x00, 0x80] }]);
  b.reglages.Slider1.valeur = 100;
  b.envoyer(annonce.id, 1, 0x1101);
  b.aller(1020);
  assert.deepEqual(sansEcho(b.lire())[0].paquets[0].charge, [0x00, 0xff]);
});

test('the product id: the slider gives it, the ring does not answer', () => {
  const b = ligne(['Slider1', 'RgbRing1']);
  const annonces = b.id();
  b.aller(1000);
  b.lire();
  for (const f of annonces) b.envoyer(f.id, 0, 0x1181);
  b.aller(1010);
  const reponses = sansEcho(b.lire());
  assert.equal(reponses.length, 1);
  assert.equal(lireU32(reponses[0].paquets[0].charge), 1054684252);
});

test('the ring: 8 LEDs, brightness 100 and 75 mA at the start, a set with ACK is acknowledged', () => {
  const b = ligne(['RgbRing1']);
  const [{ id }] = b.id();
  b.aller(1000);
  b.lire();
  for (const registre of [0x1182, 0x1001, 0x1007]) b.envoyer(id, 1, registre);
  b.aller(1010);
  assert.deepEqual(
    sansEcho(b.lire()).map((f) => f.paquets[0].charge),
    [[8, 0], [100], [75, 0]],
  );
  const pixels = Array.from({ length: 24 }, (_, i) => i);
  const envoi = trame(id, CMD | ACK, [{ index: 1, commande: 0x2002, charge: pixels }]);
  b.l.ecrire(envoi);
  b.aller(1020);
  const [ack] = sansEcho(b.lire());
  assert.deepEqual(ack.id, id);
  assert.deepEqual(ack.paquets, [{ index: 0x3f, commande: lireU16(envoi), charge: [] }]);
  assert.deepEqual(b.anneaux.at(-1), { cle: 'RgbRing1', pixels, luminosite: 100 });
  b.envoyer(id, 1, 0x2001, [26], CMD | ACK);
  assert.deepEqual(b.anneaux.at(-1), { cle: 'RgbRing1', pixels, luminosite: 26 });
});

test('the keycap: down, hold every 500 ms, up with the time held; 3 copies of each event', () => {
  const b = ligne(['KeycapButton1']);
  const [{ id }] = b.id();
  b.aller(1000);
  b.lire();
  b.l.appuyer('KeycapButton1', true, 1000);
  b.envoyer(id, 1, 0x1101);
  b.aller(1700);
  b.l.appuyer('KeycapButton1', false, 1700);
  b.aller(1800);
  const trames = sansEcho(b.lire()).filter((f) => f.paquets[0].index === 1);
  const vus = trames.map((f) => [f.paquets[0].commande, f.paquets[0].charge]);
  assert.deepEqual(vus, [
    [0x8101, []],
    [0x1101, [0xff, 0xff]],
    [0x8101, []],
    [0x8101, []],
    [0x8281, u32(500)],
    [0x8281, u32(500)],
    [0x8281, u32(500)],
    [0x8302, u32(700)],
    [0x8302, u32(700)],
    [0x8302, u32(700)],
  ]);
});

test('the magnet: active from 18.8 % with a negative strength, inactive when back under', () => {
  const b = ligne(['MagnetSensor1']);
  const [{ id }] = b.id();
  b.aller(1000);
  b.lire();
  b.reglages.MagnetSensor1.valeur = 18;
  b.envoyer(id, 1, 0x1101);
  b.aller(1100);
  let trames = sansEcho(b.lire()).filter((f) => f.paquets[0].index === 1);
  assert.deepEqual(
    trames.map((f) => f.paquets[0].charge),
    [[0xf6, 0xe8]],
    '-18 % of 32767 = -5898, no event yet',
  );
  b.reglages.MagnetSensor1.valeur = 19;
  b.aller(1200);
  b.l.disponibles();
  b.reglages.MagnetSensor1.valeur = 0;
  b.aller(1300);
  b.l.disponibles();
  b.aller(1400);
  trames = sansEcho(b.lire()).filter((f) => f.paquets[0].index === 1);
  assert.deepEqual(
    trames.map((f) => f.paquets[0].commande),
    [0x8101, 0x8101, 0x8101, 0x8202, 0x8202, 0x8202],
  );
});

test('the rotary button: its position in clicks, 20 a turn, and its button', () => {
  const b = ligne(['RotaryButton1']);
  const [{ id }] = b.id();
  b.aller(1000);
  b.lire();
  b.reglages.RotaryButton1.valeur = -3;
  b.envoyer(id, 1, 0x1101);
  b.envoyer(id, 1, 0x1180);
  b.l.appuyer('RotaryButton1', true, 1000);
  b.aller(1010);
  const vus = sansEcho(b.lire()).map((f) => [f.paquets[0].index, f.paquets[0].commande]);
  assert.deepEqual(vus.slice(0, 3), [
    [2, 0x8101],
    [1, 0x1101],
    [1, 0x1180],
  ]);
  b.envoyer(id, 1, 0x1101);
  b.aller(1020);
  const reponse = sansEcho(b.lire()).find((f) => f.paquets[0].commande === 0x1101);
  assert.deepEqual(reponse.paquets[0].charge, u32(-3));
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
  b.envoyer(id, 1, 0x2001, [26], CMD | ACK);
  b.lire();
  b.reglages.RgbRing1.branche = false;
  b.envoyer(id, 1, 0x1182);
  b.aller(3000);
  assert.deepEqual(sansEcho(b.lire()), []);
  b.reglages.RgbRing1.branche = true;
  b.l.disponibles();
  b.aller(3600);
  const [annonce] = sansEcho(b.lire());
  assert.equal(annonce.paquets[0].charge[0], 0x11);
  b.envoyer(id, 1, 0x1001);
  b.aller(3610);
  assert.deepEqual(sansEcho(b.lire())[0].paquets[0].charge, [100]);
});
