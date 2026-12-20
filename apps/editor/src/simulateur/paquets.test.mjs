import assert from 'node:assert/strict';
import test from 'node:test';
import { creerPaquets } from './paquets.mjs';

function creer() {
  const banc = { t: 1000, envois: [] };
  banc.paquets = creerPaquets({
    envoyer: (p) => banc.envois.push(p),
    horloge: () => banc.t,
    attendre: (ms) => (banc.t += ms),
  });
  banc.ecrire = (texte) => {
    for (const octet of new TextEncoder().encode(texte)) banc.paquets.ecrire(octet);
  };
  return banc;
}

test('every line is sent as soon as it is complete, some 500 a second at most', () => {
  const b = creer();
  b.ecrire('un\ndeux\n');
  assert.deepEqual(b.envois, ['un\n', 'deux\n']);
  assert.equal(b.t, 1000, 'no wait');
  b.ecrire('x\n'.repeat(998));
  assert.equal(b.envois.join(''), `un\ndeux\n${'x\n'.repeat(998)}`);
  assert.ok(b.t - 1000 >= 1900 && b.t - 1000 <= 2100, `${b.t - 1000} ms`);
});

test('a text without a line end leaves after 16 ms, or when it is long', () => {
  const b = creer();
  b.ecrire('un\n...');
  b.paquets.relancer();
  assert.deepEqual(b.envois, ['un\n']);
  b.t += 16;
  b.paquets.relancer();
  assert.deepEqual(b.envois, ['un\n', '...']);
  b.ecrire('y'.repeat(5000));
  assert.equal(b.envois[2], 'y'.repeat(4096));
});

test('a text without a line end leaves with vider()', () => {
  const b = creer();
  b.ecrire('Nom : ');
  assert.deepEqual(b.envois, []);
  b.paquets.vider();
  b.paquets.vider();
  assert.deepEqual(b.envois, ['Nom : ']);
});

test('a character cut between two packets is whole', () => {
  const b = creer();
  const [premier, ...suite] = new TextEncoder().encode('é');
  b.paquets.ecrire(premier);
  b.paquets.vider();
  suite.forEach(b.paquets.ecrire);
  b.paquets.terminer();
  assert.equal(b.envois.join(''), 'é');
  const long = creer();
  long.ecrire('€'.repeat(3000));
  long.paquets.terminer();
  assert.equal(long.envois.join(''), '€'.repeat(3000));
});

test('a traceback has no line of the simulator', () => {
  const b = creer();
  b.ecrire(`Traceback (most recent call last):
  File "/lib/_carte.py", line 120, in lancer
  File "main.py", line 3, in <module>
  File "/lib/steami/led.py", line 40, in on
  File "/lib/machine.py", line 9, in value
ValueError: x
`);
  b.paquets.vider();
  assert.equal(
    b.envois.join(''),
    `Traceback (most recent call last):
  File "main.py", line 3, in <module>
  File "steami/led.py", line 40, in on
ValueError: x
`,
  );
});
