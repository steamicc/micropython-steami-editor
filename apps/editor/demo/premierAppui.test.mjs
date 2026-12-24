import assert from 'node:assert/strict';
import test from 'node:test';
import { creerPremierAppui } from './premierAppui.mjs';

const NOIR = new Uint8Array(4);
const DESSIN = Uint8Array.of(0, 1, 0, 0);

// A controller whose state the test sets, and what the board receives.
function banc(context, etat = 'chargement') {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const recus = [];
  let abonne;
  const simulateur = {
    ...{ etat, image: NOIR, arretPossible: true },
    appuyer: (nom) => recus.push(`+${nom}`),
    relacher: (nom) => recus.push(`-${nom}`),
    abonner: (fn) => (abonne = fn),
  };
  const boutons = creerPremierAppui(simulateur);
  return {
    ...{ recus, simulateur, boutons },
    changer(suite) {
      Object.assign(simulateur, suite);
      abonne();
    },
    // By small steps: a timer may start another one.
    avancer(ms) {
      for (let i = 0; i < ms; i += 10) context.mock.timers.tick(10);
    },
  };
}
const taper = ({ boutons }, nom = 'MENU') => {
  boutons.appuyer(nom);
  boutons.relacher(nom);
};

test('MENU pressed while it loads: given once, after the first image', (context) => {
  const b = banc(context);
  b.boutons.attendre();
  taper(b);
  taper(b);
  b.avancer(5000);
  b.changer({ etat: 'execution' });
  b.avancer(500);
  // The screen erased by the program is not an image.
  b.simulateur.image = new Uint8Array(4);
  b.avancer(500);
  assert.deepEqual(b.recus, []);
  b.simulateur.image = DESSIN;
  b.avancer(100);
  assert.deepEqual(b.recus, []);
  b.avancer(200);
  assert.deepEqual(b.recus, ['+MENU']);
  b.avancer(200);
  assert.deepEqual(b.recus, ['+MENU', '-MENU']);
  // Then the board has it at once.
  taper(b);
  assert.equal(b.recus.length, 4);
});

test('MENU still held at the first image: released with the finger', (context) => {
  const b = banc(context, 'execution');
  b.boutons.attendre();
  b.boutons.appuyer('MENU');
  b.simulateur.image = DESSIN;
  b.avancer(1000);
  assert.deepEqual(b.recus, ['+MENU']);
  b.boutons.relacher('MENU');
  assert.deepEqual(b.recus, ['+MENU', '-MENU']);
});

test('pressed again just after it was given: a press each', (context) => {
  const b = banc(context, 'execution');
  b.boutons.attendre();
  taper(b);
  b.simulateur.image = DESSIN;
  while (b.recus.length === 0) b.avancer(10);
  b.boutons.appuyer('MENU');
  b.avancer(500);
  assert.deepEqual(b.recus, ['+MENU', '-MENU', '+MENU']);
});

test('the image of the program before does not count', (context) => {
  const b = banc(context, 'execution');
  b.simulateur.image = DESSIN;
  b.boutons.attendre();
  taper(b);
  b.avancer(1000);
  assert.deepEqual(b.recus, []);
});

test('a program that draws nothing: given all the same', (context) => {
  const b = banc(context, 'execution');
  b.boutons.attendre();
  taper(b);
  b.avancer(3000);
  assert.deepEqual(b.recus, ['+MENU', '-MENU']);
});

test('stopped before: the press is forgotten', (context) => {
  const b = banc(context);
  b.boutons.attendre();
  taper(b);
  b.changer({ arretPossible: false });
  b.boutons.attendre();
  b.changer({ etat: 'execution', arretPossible: true });
  b.simulateur.image = DESSIN;
  b.avancer(5000);
  assert.deepEqual(b.recus, []);
});

test('the other buttons are given at once', (context) => {
  const b = banc(context);
  b.boutons.attendre();
  taper(b, 'A');
  assert.deepEqual(b.recus, ['+A', '-A']);
});
