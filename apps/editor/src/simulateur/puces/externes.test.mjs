// The modules of the page on the line, seen from the engine: the test plays the page and the
// program.
import assert from 'node:assert/strict';
import test from 'node:test';
import { creerExternes } from './externes.mjs';
import { creerLigne, trame } from './ligneJacdac.mjs';

const CMD = 0x01;
const SET = 0x2000;
const GET = 0x1000;
const ID = [226, 1, 2, 3, 4, 5, 6, 7];
const ID2 = [227, 1, 2, 3, 4, 5, 6, 7];

const module = (plus = {}) => ({
  ...{ cle: 'ext:1', produit: 5, branche: true, version: 1 },
  appareils: [{ id: ID, premiereAnnonce: 40 }],
  services: [
    {
      classe: 0x12fc9103,
      registres: [
        [2, [90], true],
        [3, [7], false],
        [1, [0], true],
      ],
    },
  ],
  ...plus,
});

function banc(modules = [module()]) {
  let t = 0;
  let lots = [];
  const AUCUN = [];
  const dits = [];
  const ligne = creerLigne({
    maintenant: () => t,
    surEcriture: (...recu) => externes.surEcriture(...recu),
    surCommande: (...recu) => externes.surCommande(...recu),
    identifier: (...recu) => externes.identifier(...recu),
  });
  const externes = creerExternes({
    ligne,
    memoire: {
      lotsModules() {
        const lus = lots;
        lots = AUCUN;
        return lus;
      },
    },
    courrier: {
      place: (quoi) => dits.push(['place', quoi]),
      jacdac: ({ genre, code, octets, duProgramme }) =>
        dits.push([genre, code, [...octets], duProgramme]),
    },
    maintenant: () => t,
  });
  externes.accorder(modules);
  ligne.ouvrir(1_000_000, 4096);
  return {
    externes,
    ligne,
    aller: (ms) => (t += ms),
    donner(...ops) {
      lots = [ops];
      externes.suivre();
    },
    dits: () => dits.splice(0),
    envoyer: (commande, charge = [], { id = ID, index = 1 } = {}) =>
      ligne.ecrire(trame(id, CMD, [{ index, commande, charge }])),
    // The packets that the modules sent up to now: [first byte of the id, index, command, ...].
    recus() {
      t += 5;
      const lus = ligne.lire(4096);
      const paquets = [];
      for (let i = 0; i < lus.length; i += 12 + lus[i + 2]) {
        if (lus[i + 3] & CMD) continue;
        const n = lus[i + 12];
        const commande = lus[i + 14] | (lus[i + 15] << 8);
        paquets.push([lus[i + 4], lus[i + 13], commande, ...lus.slice(i + 16, i + 16 + n)]);
      }
      return paquets;
    },
  };
}
const registre = (octets, code = 2) => ({
  ...{ genre: 'registre', cle: 'ext:1', service: 0 },
  ...{ code, octets },
});

test('what the program writes is told at once, in its order: it may never wait again', () => {
  const b = banc();
  for (const n of [1, 2, 3]) b.envoyer(SET | 2, [n]);
  b.envoyer(SET | 1, [1]);
  b.envoyer(0x80, [4]);
  b.envoyer(SET | 2, [5]);
  assert.deepEqual(b.dits(), [
    ['registre', 2, [1], true],
    ['registre', 2, [2], true],
    ['registre', 2, [3], true],
    ['registre', 1, [1], true],
    ['commande', 0x80, [4], true],
    ['registre', 2, [5], true],
  ]);
  b.aller(100);
  b.externes.suivre();
  assert.deepEqual(b.dits(), [], 'only once');
});

test('every command is told, a write to a const register is not', () => {
  const b = banc();
  for (let i = 0; i < 5; i++) b.envoyer(0x80, [i]);
  b.envoyer(SET | 3, [1]);
  b.envoyer(0x81, [], { index: 0 });
  assert.deepEqual(b.dits(), [
    ...[0, 1, 2, 3, 4].map((i) => ['commande', 0x80, [i], true]),
    ['identifier', 0x81, [], true],
  ]);
});

test('a batch is said to be read, then its changes are told as those of the page', () => {
  const b = banc();
  b.donner(registre([5]), registre([6], 3));
  assert.deepEqual(b.dits(), [
    ['place', 'modules'],
    ['registre', 2, [5], false],
    ['registre', 3, [6], false],
  ]);
  b.envoyer(GET | 3);
  assert.deepEqual(b.recus(), [[226, 1, GET | 3, 6]]);
});

test('two ids are one module: the same registers, one plug, its events from both', () => {
  const appareils = [ID, ID2].map((id) => ({ id, premiereAnnonce: 400 }));
  const b = banc([module({ appareils })]);
  b.envoyer(SET | 2, [1], { id: ID2 });
  assert.deepEqual(b.dits(), [['registre', 2, [1], true]]);
  b.envoyer(GET | 2);
  b.envoyer(GET | 2, [], { id: ID2 });
  assert.deepEqual(b.recus(), [
    [226, 1, GET | 2, 1],
    [227, 1, GET | 2, 1],
  ]);
  b.donner({ genre: 'evenement', cle: 'ext:1', service: 0, code: 4, octets: [9] });
  assert.deepEqual(b.recus(), [
    [226, 1, 0x8104, 9],
    [227, 1, 0x8104, 9],
  ]);
  b.donner({ genre: 'retirer', cle: 'ext:1' });
  b.aller(1000);
  assert.deepEqual(b.recus(), []);
});

test('unplugged: what the program writes then is not told', () => {
  const b = banc();
  b.donner({ genre: 'retirer', cle: 'ext:1' });
  assert.deepEqual(b.dits(), [['place', 'modules']]);
  b.envoyer(SET | 2, [3]);
  assert.deepEqual(b.dits(), []);
});

test('plugged again: it has its first values', () => {
  const b = banc();
  b.envoyer(SET | 2, [1]);
  b.dits();
  b.donner({ genre: 'poser', module: module({ version: 2 }) });
  assert.deepEqual(b.dits(), [['place', 'modules']]);
  b.envoyer(GET | 2);
  assert.deepEqual(b.recus(), [[226, 1, GET | 2, 90]]);
});

test('between two lines of the console: the modules follow the page, and go on announcing', () => {
  const b = banc();
  b.aller(1100);
  assert.deepEqual(
    b.recus().map((p) => p[3] & 15),
    [1, 2, 3],
  );
  const services = [{ classe: 0x12fc9103, registres: [[2, [33], true]] }];
  b.externes.accorder([module({ services })]);
  b.envoyer(GET | 2);
  assert.deepEqual(b.recus(), [[226, 1, GET | 2, 33]]);
  b.aller(500);
  assert.deepEqual(
    b.recus().map((p) => p[3] & 15),
    [4],
    'not restarted',
  );
  b.externes.accorder([module({ version: 2 })]);
  b.aller(100);
  assert.deepEqual(
    b.recus().map((p) => p[3] & 15),
    [1],
    'plugged again',
  );
  b.externes.accorder([module({ version: 2, branche: false })]);
  b.aller(1000);
  assert.deepEqual(b.recus(), []);
  b.externes.accorder([]);
  b.aller(1000);
  assert.deepEqual(b.recus(), []);
});
