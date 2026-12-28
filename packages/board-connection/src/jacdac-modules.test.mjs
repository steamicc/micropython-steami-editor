import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ABSENCE_MODULE_MS, MUTISME_MS, creerModulesJacdac } from './jacdac-modules.mjs';
import { crc16 } from './jacdac-trames.mjs';

const CURSEUR = '0102030405060708';
const CARTE = 'aabbccddeeff0011';
const POTENTIOMETRE = 0x1f274746;
const BOUTON = 0x1473a263;
const CODEUR = 0x10fa29c9;
const LED = 0x1609d4f0;
const SERVO = 0x12fc9103;
const RUBAN = 0x126f00e0;

const deux = (n) => [n & 0xff, (n >> 8) & 0xff];
const quatre = (n) => [...deux(n & 0xffff), ...deux(n >>> 16)];

// liste: [service, command, bytes] of each packet.
function trame(id, drapeaux, ...liste) {
  const donnees = liste.flatMap(([index, commande, charge]) => {
    const vide = Array((4 - (charge.length % 4)) % 4).fill(0);
    return [charge.length, index, ...deux(commande), ...charge, ...vide];
  });
  const suite = [donnees.length, drapeaux, ...id.match(/../g).map((h) => parseInt(h, 16))];
  const octets = Uint8Array.from([0, 0, ...suite, ...donnees]);
  octets.set(deux(crc16(octets, 2)));
  return octets;
}
const annonce = (id, classes, nombre = 15) =>
  trame(id, 0, [0, 0, [0x10 | nombre, 3, 1, 0, ...classes.flatMap(quatre)]]);
const mesure = (id, index, octets) => trame(id, 0, [index, 0x1101, octets]);
const regle = (id, index, registre, octets) => trame(id, 1, [index, 0x2000 | registre, octets]);

function creerTable() {
  let t = 0;
  const table = creerModulesJacdac({ maintenant: () => t, planifier: (fn) => fn() });
  return Object.assign(table, { avancer: (ms) => (t += ms) });
}
const valeurs = (table) =>
  table.modules.map(({ services }) => services.map(({ valeur }) => valeur?.texte ?? null));

test('a module shows as soon as it announces itself, without a value', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  assert.deepEqual(table.modules, [
    {
      id: CURSEUR,
      court: '0102',
      services: [
        {
          index: 1,
          classe: POTENTIOMETRE,
          nom: 'Potentiomètre',
          valeur: null,
          evenement: null,
        },
      ],
    },
  ]);
});

test('the classes of the modules are known at once', () => {
  const table = creerModulesJacdac({ maintenant: () => 0, planifier: () => {} });
  table.trame(annonce(CURSEUR, [CODEUR, BOUTON]));
  assert.deepEqual(table.modules, []);
  assert.deepEqual(table.classes, { [CURSEUR]: [CODEUR, BOUTON] });
});

test('the board, without a service, is not a module', () => {
  const table = creerTable();
  table.trame(annonce(CARTE, []));
  assert.deepEqual(table.modules, []);
});

test('the values that the program reads, for each service', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [CODEUR, BOUTON]));
  table.trame(mesure(CURSEUR, 1, [12, 0, 0, 0]));
  assert.deepEqual(valeurs(table), [['12 crans', null]]);
  table.trame(mesure(CURSEUR, 2, [0xff, 0xff]));
  assert.deepEqual(valeurs(table), [['12 crans', '100 %']]);
});

test('the values that the program writes', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [SERVO, LED, RUBAN]));
  table.trame(regle(CURSEUR, 1, 2, [0, 0, 90, 0]));
  table.trame(regle(CURSEUR, 1, 1, [1]));
  table.trame(regle(CURSEUR, 2, 2, [255, 0, 0, 0, 0, 255]));
  table.trame(trame(CURSEUR, 1, [3, 0x81, [0xd0, 0xc0, 2, 1, 2, 3, 4, 5, 6, 0xd5, 0]]));
  assert.deepEqual(valeurs(table)[0].slice(0, 2), ['90°, activé', '2 couleurs']);
  assert.deepEqual(table.modules[0].services[1].valeur.couleurs, [
    'rgb(255, 0, 0)',
    'rgb(0, 0, 255)',
  ]);
  assert.match(valeurs(table)[0][2], /^l’affichage de|^un programme/);
});

test('the colours of a strip follow the program', () => {
  const table = creerTable();
  const afficher = (...couleurs) =>
    table.trame(
      trame(CURSEUR, 1, [1, 0x81, [0xd0, 0xc0, couleurs.length / 3, ...couleurs, 0xd5, 0]]),
    );
  const couleurs = () => table.modules[0].services[0].valeur.couleurs;
  table.trame(annonce(CURSEUR, [RUBAN]));
  afficher(255, 0, 0, 0, 0, 255);
  assert.deepEqual(couleurs(), ['rgb(255, 0, 0)', 'rgb(0, 0, 255)']);
  // The text does not change, the colours do.
  afficher(0, 255, 0, 0, 255, 0);
  assert.deepEqual(couleurs(), ['rgb(0, 255, 0)', 'rgb(0, 255, 0)']);
  const avant = table.modules;
  afficher(0, 255, 0, 0, 255, 0);
  assert.equal(table.modules, avant);
  // One colour for the whole strip.
  table.trame(trame(CURSEUR, 1, [1, 0x81, [0xd0, 0xc1, 255, 140, 0, 0xd5, 0]]));
  assert.deepEqual(table.modules[0].services[0].valeur, {
    texte: 'l’affichage de 1 couleur',
    couleurs: ['rgb(255, 140, 0)'],
  });
  // Another light program, which this page does not read.
  table.trame(trame(CURSEUR, 1, [1, 0x81, [0xd1, 0xc1, 9, 9, 9]]));
  assert.equal(couleurs(), undefined);
});

// The modules and the board go on announcing themselves, as after Ctrl-C.
function laisser(table, ms) {
  for (let t = 0; t < ms; t += 500) {
    table.avancer(500);
    table.trame(annonce(CURSEUR, [POTENTIOMETRE, RUBAN]));
    table.trame(annonce(CARTE, []));
  }
}

test('a program that reads no more is told, though frames still come', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE, RUBAN]));
  table.trame(mesure(CURSEUR, 1, [0, 128]));
  let dits = 0;
  table.abonner(() => dits++);
  laisser(table, MUTISME_MS);
  assert.equal(table.muet, false);
  laisser(table, 1000);
  assert.equal(table.muet, true);
  assert.equal(dits, 1);
  assert.equal(valeurs(table)[0][0], '50 %');
  // It reads again, the same value.
  table.trame(mesure(CURSEUR, 1, [0, 128]));
  assert.equal(table.muet, false);
  assert.equal(dits, 2);
  // Then only drives the strip: it still speaks.
  for (let i = 0; i < 4; i++) {
    laisser(table, MUTISME_MS / 2);
    table.trame(trame(CURSEUR, 1, [2, 0x81, [0xd0, 0xc0, 1, i, 0, 0, 0xd5, 0]]));
    assert.equal(table.muet, false);
  }
  laisser(table, MUTISME_MS + 500);
  assert.equal(table.muet, true);
  table.repartir();
  assert.equal(table.muet, false);
});

test('what the power modules tell each other is not the program', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE, RUBAN]));
  table.trame(mesure(CURSEUR, 1, [0, 128]));
  // « shutdown », to all the power modules, as seen on kit B: 64 in 32 s.
  const ALIMENTATIONS = '5ac9a41faaaaaaaa';
  for (let t = 0; t <= MUTISME_MS; t += 500) {
    laisser(table, 500);
    table.trame(trame(ALIMENTATIONS, 5, [0x3d, 0x80, []]));
  }
  assert.equal(table.muet, true);
});

test('a program that only wrote may rest: its values are still right', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE, RUBAN]));
  table.trame(trame(CURSEUR, 1, [2, 0x81, [0xd0, 0xc0, 1, 255, 0, 0, 0xd5, 0]]));
  laisser(table, 2 * MUTISME_MS);
  assert.equal(table.muet, false);
});

test('a value written once, before the announce, is not lost', () => {
  const table = creerTable();
  table.trame(regle(CURSEUR, 1, 2, [0, 0, 255]));
  table.trame(regle(CURSEUR, 1, 2, [255, 0, 0]));
  assert.deepEqual(table.modules, []);
  table.trame(annonce(CURSEUR, [LED]));
  assert.deepEqual(table.modules[0].services[0].valeur.couleurs, ['rgb(255, 0, 0)']);
});

test('the axes of the accelerometer are those that the program gets', () => {
  const table = creerTable();
  const g = (v) => quatre(Math.round(v * 2 ** 20) >>> 0);
  table.trame(annonce(CURSEUR, [0x1f140409]));
  table.trame(mesure(CURSEUR, 1, [...g(-0.15), ...g(-0.01), ...g(0.96)]));
  assert.deepEqual(valeurs(table), [['x 0,01 g, y -0,15 g, z -0,96 g']]);
});

test('another program keeps the modules, not their values', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  table.trame(mesure(CURSEUR, 1, [0, 0x80]));
  table.repartir();
  assert.deepEqual(valeurs(table), [[null]]);
  table.trame(mesure(CURSEUR, 1, [0, 0x40]));
  assert.deepEqual(valeurs(table), [['25 %']]);
});

test('a module that does not come back in another program goes', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  table.repartir();
  for (let t = 0; t <= ABSENCE_MODULE_MS; t += 500) {
    table.avancer(500);
    table.trame(annonce(CARTE, []));
  }
  assert.deepEqual(table.modules, []);
});

test('a question of the program, or a write that is not its value, changes nothing', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  table.trame(trame(CURSEUR, 1, [1, 0x1101, []]));
  table.trame(regle(CURSEUR, 1, 3, [255]));
  assert.deepEqual(valeurs(table), [[null]]);
});

test('an event counts once, and again after a restart of the module', () => {
  const table = creerTable();
  const appui = trame(CURSEUR, 0, [1, 0x8101, []]);
  table.trame(annonce(CURSEUR, [BOUTON]));
  for (let i = 0; i < 3; i++) table.trame(appui);
  const { evenement } = table.modules[0].services[0];
  assert.equal(evenement.texte, 'un appui');
  table.trame(annonce(CURSEUR, [BOUTON], 1));
  table.trame(appui);
  assert.equal(table.modules[0].services[0].evenement.numero, evenement.numero + 1);
});

test('a service that is not known shows with its number', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [0x13ac1234]));
  table.trame(mesure(CURSEUR, 1, [1, 2]));
  assert.equal(table.modules[0].services[0].nom, 'Service 0x13ac1234');
  assert.deepEqual(valeurs(table), [[null]]);
});

test('the board that a MakeCode program announces is not a module', () => {
  const table = creerTable();
  table.trame(annonce(CARTE, [0x103c4ee5, 0x12dc1fca, 0x1e4b7e66]));
  assert.deepEqual(table.modules, []);
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  assert.deepEqual(
    table.modules.map(({ id }) => id),
    [CURSEUR],
  );
});

test('a module unplugged goes, while the others speak', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  for (let t = 0; t <= ABSENCE_MODULE_MS; t += 500) {
    assert.equal(table.modules.length, 1);
    table.avancer(500);
    table.trame(annonce(CARTE, []));
  }
  assert.deepEqual(table.modules, []);
});

test('a program that waits for long loses no module', () => {
  const table = creerTable();
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  table.trame(mesure(CURSEUR, 1, [0, 0x80]));
  table.avancer(60_000);
  table.trame(annonce(CARTE, []));
  assert.deepEqual(valeurs(table), [['50 %']]);
});

test('a wrong frame is left out', () => {
  const table = creerTable();
  const abimee = annonce(CURSEUR, [POTENTIOMETRE]);
  abimee[14] ^= 1;
  table.trame(abimee);
  table.trame(new Uint8Array(3));
  assert.deepEqual(table.modules, []);
});

test('it tells a change only, and many at once', () => {
  let faire = null;
  let fois = 0;
  const table = creerModulesJacdac({ maintenant: () => 0, planifier: (fn) => (faire = fn) });
  table.abonner(() => fois++);
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  table.trame(mesure(CURSEUR, 1, [1, 2]));
  faire();
  assert.equal(fois, 1);
  faire = null;
  table.trame(annonce(CURSEUR, [POTENTIOMETRE]));
  table.trame(mesure(CURSEUR, 1, [1, 2]));
  assert.equal(faire, null);
  table.vider();
  faire();
  assert.deepEqual(table.modules, []);
});
