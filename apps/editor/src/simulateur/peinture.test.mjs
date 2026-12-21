import assert from 'node:assert/strict';
import test from 'node:test';
import { couleurAffichee, couleurLed, couleurPixel, pixelsDe } from './peinture.mjs';

test('two pixels a byte, the left one in the high bits, in the colours of the board', () => {
  const image = new Uint8Array((240 * 240) / 2);
  image[0] = 0x57; // white, then red
  image[120] = 0x0c; // second row: black, then orange
  const pixels = pixelsDe(image);
  const pixel = (x, y) => [...pixels.slice(4 * (y * 240 + x), 4 * (y * 240 + x) + 4)];
  assert.equal(pixels.length, 240 * 240 * 4);
  assert.deepEqual(pixel(0, 0), [255, 255, 255, 255]);
  assert.deepEqual(pixel(1, 0), [255, 85, 85, 255]);
  assert.deepEqual(pixel(0, 1), [0, 0, 0, 255]);
  assert.deepEqual(pixel(1, 1), [255, 165, 0, 255]);
});

test('the three lights of the LED mix', () => {
  const led = (rouge, vert, bleu) => couleurLed({ rouge, vert, bleu });
  assert.equal(led(false, false, false), 'eteinte');
  assert.equal(led(true, false, false), 'rouge');
  assert.equal(led(false, true, false), 'verte');
  assert.equal(led(false, false, true), 'bleue');
  assert.equal(led(true, true, false), 'jaune');
  assert.equal(led(false, true, true), 'cyan');
  assert.equal(led(true, false, true), 'magenta');
  assert.equal(led(true, true, true), 'blanche');
});

test('a pixel of the RGB Ring: its colour, and as the page draws it at its brightness', () => {
  assert.equal(couleurPixel([255, 100, 0]), 'rouge');
  assert.equal(couleurPixel([200, 0, 255]), 'magenta');
  assert.equal(couleurPixel([21, 0, 0]), 'eteinte');
  assert.equal(couleurAffichee([255, 0, 0], 255), 'rgb(255, 0, 0)');
  assert.equal(couleurAffichee([255, 128, 0], 26), 'rgb(90, 45, 0)');
  assert.equal(couleurAffichee([255, 255, 255], 0), 'rgb(0, 0, 0)');
});
