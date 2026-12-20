import assert from 'node:assert/strict';
import test from 'node:test';
import { creerCarte } from './carte.mjs';
import { coteMoteur, creerMemoire } from './memoire.mjs';

const DESCENDANT = 2;

// A board whose time is `heure.t`. The clock of the page is ahead by `avance` ms;
// heure.ensuite() is called once, just after the engine has read its clock.
function creer({ avance = 0 } = {}) {
  const heure = { t: 1000, ensuite: null };
  const horloge = () => {
    const { t, ensuite } = heure;
    heure.ensuite = null;
    ensuite?.();
    return t;
  };
  const page = creerMemoire({ horloge: () => heure.t + avance });
  const carte = creerCarte({ memoire: coteMoteur(page.tampon), horloge });
  const ligne = carte.ecouter(carte.broche('A_BUTTON'), DESCENDANT);
  assert.equal(carte.suivant(), -1);
  return { heure, page, carte, ligne };
}

// dormir() for real: it must not wait while a change has not been given.
function dureeDeDormir(carte) {
  const debut = performance.now();
  carte.dormir(carte.reel() + 1000, () => {});
  return performance.now() - debut;
}

for (const avance of [0, 5, -5]) {
  test(`a press is given before a wait, the clock of the page at ${avance} ms`, () => {
    const { page, carte, ligne } = creer({ avance });
    page.appuyer('A');
    assert.equal(carte.suivant(), ligne);
  });
}

test('a press that lands after the engine has read its clock is not slept on', () => {
  const { heure, page, carte, ligne } = creer();
  heure.ensuite = () => {
    heure.t += 0.5;
    page.appuyer('A');
  };
  const premier = carte.suivant();
  if (premier === -1) assert.ok(dureeDeDormir(carte) < 500);
  assert.equal(premier === -1 ? carte.suivant() : premier, ligne);
});

test('a press between suivant() and dormir() is not slept on', () => {
  const { page, carte, ligne } = creer({ avance: 5 });
  page.appuyer('A');
  assert.ok(dureeDeDormir(carte) < 500);
  assert.equal(carte.suivant(), ligne);
});

test('a press after the time of a timer comes after its callback', () => {
  const { heure, page, carte, ligne } = creer();
  carte.armer(16, 20, true);
  heure.t += 30;
  page.appuyer('A');
  heure.t += 10;
  assert.equal(carte.suivant(), 16);
  carte.fini();
  assert.equal(carte.suivant(), ligne);
});

test('the time that the program reads never goes back', () => {
  const { heure, carte } = creer();
  carte.armer(16, 20, false);
  heure.t += 25;
  let lu = -Infinity;
  const lire = () => {
    const t = carte.temps();
    assert.ok(t >= lu, `${t} after ${lu}`);
    lu = t;
  };
  // Each callback lasts 30 ms, longer than its period.
  for (let i = 0; i < 6; i++) {
    // -1: the program has its turn between the late callbacks.
    if (carte.suivant() === -1) {
      lire();
      continue;
    }
    lire();
    heure.t += 30;
    lire();
    carte.fini();
  }
  lire();
});
