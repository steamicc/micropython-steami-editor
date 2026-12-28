import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serviceDe, valeurDe } from '@steamicc/board-connection/jacdac-services';
import table from '../simulateur/extensions/servicesJacdac.json' with { type: 'json' };

const CONTROLE = 0;
// What the library reads and writes in each service (lib/jacdac of micropython-steami-lib).
const LUS = {
  [CONTROLE]: [0x181],
  0x1f140409: [0x101, 0x103],
  0x1421bac7: [0x101, 0x103],
  0x16c810b8: [0x101, 0x103],
  0x183fc4a2: [],
  0x1473a263: [0x101],
  0x17dc9a1c: [0x101, 0x103],
  0x126c4cb2: [0x101, 0x103],
  0x12fe180f: [0x101],
  0x1d4aa3b3: [0x101, 0x103],
  0x1fa4c95a: [0x181],
  0x183fe656: [0x001],
  0x1609d4f0: [0x182],
  0x126f00e0: [0x081],
  0x10fa29c9: [0x101],
  0x12fc9103: [],
  0x1f274746: [0x101],
  0x141a6b8a: [0x101, 0x103],
  0x1e9778c5: [0x101, 0x103],
};
const ECRITS = {
  0x1f140409: [0x001],
  0x1421bac7: [0x001],
  0x16c810b8: [0x001],
  0x17dc9a1c: [0x001],
  0x126c4cb2: [0x001],
  0x1d4aa3b3: [0x001],
  0x141a6b8a: [0x001],
  0x1e9778c5: [0x001],
  0x183fe656: [0x001],
  0x1609d4f0: [0x001, 0x002, 0x007],
  0x126f00e0: [0x001, 0x007, 0x081],
  0x12fc9103: [0x001, 0x002],
};
// The base register of every sensor, which the table leaves out: 1 to measure, 0 to sleep.
const INTENSITE = 0x001;

const classes = Object.keys(LUS).map(Number);
const deLaTable = (classe) => Object.values(table.services).find(([c]) => c === classe)[1];

test('the 18 services of the library, and the control one', () => {
  assert.equal(classes.length, 19);
  for (const classe of classes) {
    const service = serviceDe(classe);
    assert.ok(service.nom, `0x${classe.toString(16)}`);
    assert.match(service.article, /^(le |l’)$/);
  }
  assert.equal(serviceDe(0x12345678), null);
  assert.equal(serviceDe(null), null);
});

test('the numbers and the formats are those of the table of the simulator', () => {
  for (const classe of classes) {
    const { registres, commandes, evenements } = serviceDe(classe);
    const membres = deLaTable(classe);
    const verifier = (notres, genres) => {
      for (const [numero, { format }] of Object.entries(notres)) {
        const sien = membres.find(([genre, , n]) => genres.includes(genre) && n === Number(numero));
        const quoi = `0x${classe.toString(16)} ${genres[0]} 0x${Number(numero).toString(16)}`;
        if (!sien && ECRITS[classe]?.includes(INTENSITE) && Number(numero) === INTENSITE) continue;
        assert.ok(sien, quoi);
        assert.equal(format, sien[3], quoi);
      }
    };
    verifier(registres, ['rw', 'ro', 'const']);
    verifier(commandes, ['command']);
    verifier(evenements, ['event']);
  }
});

test('each register that the library reads or writes has a value to show', () => {
  for (const [liste, quoi] of [
    [LUS, 'read'],
    [ECRITS, 'written'],
  ]) {
    for (const [classe, numeros] of Object.entries(liste)) {
      for (const numero of numeros) {
        const nom = `${quoi}: 0x${Number(classe).toString(16)} 0x${numero.toString(16)}`;
        assert.ok(serviceDe(Number(classe)).registres[numero]?.texte, nom);
        assert.match(valeurDe(Number(classe), numero, Array(12).fill(0)).texte, /./, nom);
      }
    }
  }
});

const VALEURS = [
  ['light', 0x17dc9a1c, 0x101, [0x0e, 0xed], '92,6 %'],
  ['light, full', 0x17dc9a1c, 0x101, [0xff, 0xff], '100 %'],
  ['temperature', 0x1421bac7, 0x101, [0x00, 0x56, 0, 0], '21,5 °C'],
  ['temperature, below zero', 0x1421bac7, 0x101, [0x00, 0xf6, 0xff, 0xff], '-2,5 °C'],
  ['humidity', 0x16c810b8, 0x101, [0x00, 0xb5, 0, 0], '45,3 %'],
  ['button', 0x1473a263, 0x101, [0xff, 0xff], '100 %'],
  ['magnet, one pole', 0x12fe180f, 0x101, [0x00, 0xc0], '-50 %'],
  ['rotary, back', 0x10fa29c9, 0x101, [0xfd, 0xff, 0xff, 0xff], '-3 crans'],
  ['rotary, one', 0x10fa29c9, 0x101, [1, 0, 0, 0], '1 cran'],
  ['pH', 0x1e9778c5, 0x101, [0x00, 0x72], 'pH 7,1'],
  ['distance', 0x141a6b8a, 0x101, [0x9a, 0x59, 0, 0], '35 cm'],
  ['relay', 0x183fe656, 0x001, [1], 'activé'],
  ['power', 0x1fa4c95a, 0x181, [2], 'surcharge'],
  ['power, unknown', 0x1fa4c95a, 0x181, [9], 'code 9'],
  ['ring', 0x1609d4f0, 0x182, [8, 0], '8 LED'],
  ['ring, colours', 0x1609d4f0, 0x002, Array(24).fill(1), '8 couleurs'],
  ['ring, one colour', 0x1609d4f0, 0x002, [1, 2, 3], '1 couleur'],
  ['ring, brightness', 0x1609d4f0, 0x001, [26], '10,2 %'],
  ['ring, current', 0x1609d4f0, 0x007, [60, 0], '60 mA'],
  ['servo', 0x12fc9103, 0x002, [0, 0, 90, 0], '90°'],
  ['status', 0x17dc9a1c, 0x103, [3, 0, 0, 0], 'en veille'],
  ['product', 0, 0x181, [0x59, 0x31, 0x09, 0x3a], '0x3A093159'],
  [
    'accelerometer',
    0x1f140409,
    0x101,
    [0, 0, 0x08, 0, 0, 0, 0xf0, 0xff, 0, 0, 0, 0],
    'x 0,5 g, y -1 g, z 0 g',
  ],
];
for (const [quoi, classe, numero, octets, texte] of VALEURS) {
  test(`value: ${quoi}`, () => assert.equal(valeurDe(classe, numero, octets).texte, texte));
}

test('no value for a register or a service not known, nor for bytes that do not fit', () => {
  assert.equal(valeurDe(0x17dc9a1c, 0x155, [1, 2]), null);
  assert.equal(valeurDe(0x12345678, 0x101, [1, 2]), null);
  assert.equal(valeurDe(null, 0x101, [1, 2]), null);
  assert.equal(valeurDe(0x17dc9a1c, 0x101, [1]), null);
  assert.equal(valeurDe(0x1609d4f0, 0x002, [1, 2]), null);
  assert.deepEqual(valeurDe(0x17dc9a1c, 0x101, [0x0e, 0xed]), { texte: '92,6 %' });
});
