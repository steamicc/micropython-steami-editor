import assert from 'node:assert/strict';
import test from 'node:test';
import { ledsDe, ledsEcrites } from './leds.mjs';

const dessiner = (champs) =>
  ledsDe({ forme: 'bande', valeur: new Uint8Array(0), luminosite: 1, ...champs });

test('a ring: the first LED at the top, then clockwise', () => {
  const { largeur, hauteur, leds } = dessiner({ forme: 'anneau', nombre: 8 });
  assert.equal(leds.length, 8);
  const [cx, cy] = [largeur / 2, hauteur / 2];
  const proche = (vu, attendu) => assert.ok(Math.abs(vu - attendu) < 1e-9, `${vu} ${attendu}`);
  const rayon = cy - leds[0].y;
  assert.ok(rayon > 0);
  for (const [i, dx, dy] of [
    [0, 0, -1],
    [2, 1, 0],
    [4, 0, 1],
    [6, -1, 0],
  ]) {
    proche(leds[i].x, cx + dx * rayon);
    proche(leds[i].y, cy + dy * rayon);
  }
  // Apart from each other, and inside the drawing, however many they are.
  const pleine = dessiner({ forme: 'anneau', nombre: 24 });
  const [un, deux] = pleine.leds;
  assert.ok(Math.hypot(un.x - deux.x, un.y - deux.y) > 16);
  assert.ok(un.y >= 8);
});

test('a strip: 20 LEDs a line, as wide as its longest line', () => {
  const { largeur, hauteur, leds } = dessiner({ nombre: 21 });
  assert.equal(leds.length, 21);
  assert.equal(leds[19].y, leds[0].y);
  assert.ok(leds[20].y > leds[0].y, 'on the second line');
  assert.equal(leds[20].x, leds[0].x);
  assert.ok(leds[19].x < largeur && leds[20].y < hauteur);
  assert.ok(dessiner({ nombre: 5 }).largeur < largeur);
  assert.equal(dessiner({ nombre: 60 }).largeur, largeur);
});

test('the colours: what is missing is off, what is too much is not drawn', () => {
  const valeur = Uint8Array.of(255, 0, 0, 0, 255);
  const couleurs = (champs) => dessiner({ valeur, ...champs }).leds.map(({ couleur }) => couleur);
  assert.deepEqual(couleurs({ nombre: 3 }), ['rgb(255, 0, 0)', 'rgb(0, 255, 0)', 'rgb(0, 0, 0)']);
  assert.deepEqual(couleurs({ nombre: 1 }), ['rgb(255, 0, 0)']);
  assert.deepEqual(couleurs({ nombre: 1, luminosite: 0 }), ['rgb(0, 0, 0)']);
  // As the ring of kit A at the same brightness (peinture.test.mjs).
  assert.deepEqual(couleurs({ nombre: 1, luminosite: 26 / 255 }), ['rgb(90, 0, 0)']);
});

test('the sentence of the LEDs', () => {
  assert.equal(
    ledsEcrites({ nom: 'Bande', nombre: 60, luminosite: 1 }),
    'Bande : 60 LED, luminosité 100 %',
  );
  assert.equal(
    ledsEcrites({ nom: 'Anneau', nombre: 8, luminosite: 0.102 }),
    'Anneau : 8 LED, luminosité 10 %',
  );
});
