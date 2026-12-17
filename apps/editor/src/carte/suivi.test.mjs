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

test('an error printed by a program that goes on is not its end', () => {
  const { fin } = lire(`MPY: soft reboot\r\n${TRACE}je continue\r\n${BANNIERE}`, 9);
  assert.equal(fin.trace, null);
});

test('a very long output before the end', () => {
  const { sortie, fin } = lire(`MPY: soft reboot\r\n${'x'.repeat(50_000)}\r\n${BANNIERE}`, 62);
  assert.equal(sortie.length, 50_002 + BANNIERE.length);
  assert.equal(fin.trace, null);
});
