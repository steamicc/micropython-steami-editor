import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErreurCapture, lireCapture } from './lecture.mjs';

const options = { broches: ['P1', 'P3'], frequence: 100000 };
const b64 = (octets) => Buffer.from(octets).toString('base64');

function codeDe(texte) {
  try {
    lireCapture(texte, options);
  } catch (e) {
    assert.ok(e instanceof ErreurCapture);
    return e.code;
  }
  return null;
}

test('decodes 6 samples, low nibble first', () => {
  const texte = `LA:DEBUT 6 0\n${b64([0x01, 0x11, 0x20])}\nLA:FIN\n`;
  const r = lireCapture(texte, options);
  assert.deepEqual([...r.echantillons], [1, 0, 1, 1, 0, 2]);
  assert.ok(r.echantillons instanceof Uint8Array);
  assert.deepEqual(r.broches, options.broches);
  assert.equal(r.frequence, 100000);
});

test('joins several base64 lines', () => {
  const texte = `LA:DEBUT 6 0\n${b64([0x01, 0x11])}\n${b64([0x20])}\nLA:FIN\n`;
  assert.deepEqual([...lireCapture(texte, options).echantillons], [1, 0, 1, 1, 0, 2]);
});

test('ignores lines before LA:DEBUT and accepts CRLF', () => {
  const texte = `MicroPython v1.2\r\n>>> \r\n> \r\nLA:DEBUT 6 0\r\n${b64([0x01, 0x11, 0x20])}\r\nLA:FIN\r\n>>> `;
  assert.deepEqual([...lireCapture(texte, options).echantillons], [1, 0, 1, 1, 0, 2]);
});

test('an odd count ignores the high nibble of the last byte', () => {
  const texte = `LA:DEBUT 3 0\n${b64([0x01, 0xf1])}\nLA:FIN\n`;
  assert.deepEqual([...lireCapture(texte, options).echantillons], [1, 0, 1]);
});

test('no edge', () => {
  assert.equal(codeDe('>>> \nLA:AUCUN_FRONT\n'), 'aucun-front');
});

test('DMA error', () => {
  assert.equal(codeDe('LA:ERREUR_DMA 15\n'), 'dma');
});

test('missing LA:FIN is incomplete', () => {
  assert.equal(codeDe(`LA:DEBUT 6 0\n${b64([0x01, 0x11, 0x20])}\n`), 'incomplet');
});

test('too few bytes is incomplete', () => {
  assert.equal(codeDe(`LA:DEBUT 6 0\n${b64([0x01, 0x11])}\nLA:FIN\n`), 'incomplet');
});

test('a traceback without LA:DEBUT is incomplete', () => {
  const texte = 'Traceback (most recent call last):\n  File "<stdin>", line 9\nMemoryError: \n';
  assert.equal(codeDe(texte), 'incomplet');
});

test('surplus bytes, invalid base64 or a malformed header are incomplete', () => {
  const octets = b64([0x01, 0x11, 0x20]);
  assert.equal(codeDe(`LA:DEBUT 6 0\n${b64([0x01, 0x11, 0x20, 0x00])}\nLA:FIN\n`), 'incomplet');
  assert.equal(codeDe('LA:DEBUT 6 0\n*pas du base64*\nLA:FIN\n'), 'incomplet');
  for (const entete of [
    'LA:DEBUT',
    'LA:DEBUT x 0',
    'LA:DEBUT -6 0',
    'LA:DEBUT 6x 0',
    'LA:DEBUT 6',
  ]) {
    assert.equal(codeDe(`${entete}\n${octets}\nLA:FIN\n`), 'incomplet', entete);
  }
});
