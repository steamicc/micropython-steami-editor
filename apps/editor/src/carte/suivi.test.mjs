import assert from 'node:assert/strict';
import test from 'node:test';
import { BANNIERE } from './fauxFlash.mjs';
import { creerLecteur } from './suivi.mjs';

const TRACE =
  'Traceback (most recent call last):\r\n  File "main.py", line 2, in <module>\r\nZeroDivisionError: divide by zero\r\n';

// Feeds the text by chunks of n characters.
function lire(texte, n) {
  const lecteur = creerLecteur();
  let sortie = '';
  let fin = null;
  for (let i = 0; i < texte.length; i += n) {
    const r = lecteur.ajouter(texte.slice(i, i + n));
    sortie += r.sortie;
    fin ??= r.fin;
  }
  return { sortie, fin };
}

for (const n of [1, 7, 62, 5000]) {
  test(`chunks of ${n}: only the output of the program, then its end`, () => {
    const { sortie, fin } = lire(
      `${BANNIERE}\r\nMPY: sync filesystems\r\nMPY: soft reboot\r\nbonjour\r\n${BANNIERE}`,
      n,
    );
    assert.equal(sortie, `bonjour\r\n${BANNIERE}`);
    assert.deepEqual(fin, { trace: null, aRetirer: BANNIERE });
  });

  test(`chunks of ${n}: a Python error is told apart`, () => {
    const { fin } = lire(`MPY: soft reboot\r\navant${TRACE}${BANNIERE}`, n);
    assert.deepEqual(fin, { trace: TRACE, aRetirer: TRACE + BANNIERE });
  });
}

test('a program that prints its version is not over', () => {
  const { fin } = lire('MPY: soft reboot\r\n3.4.0; MicroPython v1.29.0 on 2026-12-01\r\nsuite', 9);
  assert.equal(fin, null);
});

test('a banner that is not the one of a board is not the end', () => {
  const { fin } = lire('MPY: soft reboot\r\nMicroPython 1.29 on STeaMi\r\n>>> ', 9);
  assert.equal(fin, null);
});

test('the end just after an output without a line end', () => {
  const { fin } = lire(`MPY: soft reboot\r\nsans fin${BANNIERE}`, 9);
  assert.deepEqual(fin, { trace: null, aRetirer: BANNIERE });
});

const LONGUE = TRACE.replace(/ZeroDiv.*/, 'ValueError: a').concat('b\r\n\r\nc\r\n');

test('an error message on several lines: the board waits before its banner', () => {
  const lecteur = creerLecteur();
  lecteur.ajouter('MPY: soft reboot\r\navant\r\n', 0);
  lecteur.ajouter(LONGUE.slice(0, 50), 2000);
  lecteur.ajouter(LONGUE.slice(50), 2010);
  lecteur.ajouter(BANNIERE.slice(0, 20), 3510);
  const { fin } = lecteur.ajouter(BANNIERE.slice(20), 3520);
  assert.deepEqual(fin, { trace: LONGUE, aRetirer: LONGUE + BANNIERE });
});

test('the same text printed by a program that ends by itself is not an error', () => {
  const lecteur = creerLecteur();
  lecteur.ajouter('MPY: soft reboot\r\n', 0);
  lecteur.ajouter(LONGUE, 2000);
  assert.equal(lecteur.ajouter(BANNIERE, 2010).fin.trace, null);
});

test('an error printed by a program that goes on is not its end', () => {
  const { fin } = lire(`MPY: soft reboot\r\n${TRACE}je continue\r\n${BANNIERE}`, 9);
  assert.equal(fin.trace, null);
});

test('a very long output before the end', () => {
  const { sortie, fin } = lire(`MPY: soft reboot\r\n${'x'.repeat(50_000)}\r\n${BANNIERE}`, 62);
  assert.equal(sortie.length, 50_002 + BANNIERE.length);
  assert.equal(fin.trace, null);
});
