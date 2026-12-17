import assert from 'node:assert/strict';
import { test } from 'node:test';
import { erreurExpliquee, expliquer } from './explications.mjs';

// The messages are those of MicroPython (MP_ERROR_TEXT in py/).
for (const [type, message, titre, conseil] of [
  ['SyntaxError', 'invalid syntax', /écriture du code/, /deux-points.*parenthèses/],
  ['IndentationError', 'unexpected indent', /Décalage/, /espaces au début/],
  ['NameError', "name 'ecran2' isn't defined", /Nom inconnu : ecran2/, /« ecran2 »/],
  ['NameError', 'local variable referenced before assignment', /avant d’avoir/, /global/],
  ['TypeError', "unsupported types for __add__: 'str', 'int'", /Opération/, /str\(\)/],
  [
    'TypeError',
    'function takes 2 positional arguments but 3 were given',
    /Appel de fonction/,
    /nombre/,
  ],
  ['TypeError', "format string didn't convert all arguments", /Opération/, /str\(\)/],
  ['AttributeError', "'Screen' object has no attribute 'titre'", /: titre$/, /après le point/],
  ['ImportError', "no module named 'numpy'", /Module absent de la carte : numpy/, /ordinateur/],
  ['ModuleNotFoundError', "No module named 'numpy'", /absent de la carte : numpy/, /ordinateur/],
  ['ImportError', "can't import name Scren", /: Scren$/, /fichier du projet/],
  ['ValueError', 'invalid syntax for integer with base 10', /Valeur refusée/, /int\(\)/],
  ['ZeroDivisionError', 'divide by zero', /Division par zéro/, /ne vaut pas zéro/],
  [
    'MemoryError',
    'memory allocation failed, allocating 512 bytes',
    /Mémoire de la carte pleine/,
    /listes/,
  ],
]) {
  test(`${type}: ${message}`, () => {
    const r = expliquer({ type, message });
    assert.match(r.titre, titre);
    assert.match(r.conseil, conseil);
  });
}

// The values of py/mperrno.h; the name only comes for the ones of moderrno.c.
for (const [message, titre] of [
  ['[Errno 19] ENODEV', /composant ne répond pas \(code 19, ENODEV\)/],
  ['[Errno 5] EIO', /composant ne répond pas \(code 5, EIO\)/],
  ['[Errno 110] ETIMEDOUT', /composant ne répond pas \(code 110, ETIMEDOUT\)/],
  ['110', /composant ne répond pas \(code 110\)/],
  ['[Errno 2] ENOENT', /Fichier introuvable \(code 2, ENOENT\)/],
  ['[Errno 2] ENOENT: mesures.csv', /Fichier introuvable \(code 2, ENOENT\)/],
  ['[Errno 22] EINVAL', /opération.*\(code 22, EINVAL\)/],
  ['28', /opération.*\(code 28\)/],
  ["(16, 'bus')", /opération.*\(code 16\)/],
]) {
  test(`OSError: ${message}`, () => {
    const r = expliquer({ type: 'OSError', message });
    assert.match(r.titre, titre);
    assert.ok(r.conseil);
  });
}

test('OSError with a text: the text, and no cause made up', () => {
  const r = expliquer({ type: 'OSError', message: 'BLE not active' });
  assert.doesNotMatch(r.titre, /composant|code/);
  assert.match(r.conseil, /BLE not active/);
});

test('an error of a driver made from OSError keeps the code', () => {
  const r = expliquer({ type: 'BME280Error', message: '[Errno 19] ENODEV' });
  assert.match(r.titre, /composant ne répond pas/);
});

test('any other type: its name and its message', () => {
  const r = expliquer({ type: 'BME280NotFound', message: 'no BME280 at 0x76' });
  assert.match(r.titre, /BME280NotFound/);
  assert.match(r.conseil, /no BME280 at 0x76/);
  assert.ok(expliquer({ type: 'AssertionError', message: '' }).conseil);
});

test('the end of a program is not an error: no advice', () => {
  for (const type of ['KeyboardInterrupt', 'SystemExit']) {
    const r = expliquer({ type });
    assert.ok(r.titre);
    assert.equal('conseil' in r, false);
  }
});

test('a file of the project that takes the place of a module of the board', () => {
  const fichiers = ['main.py', 'steami.py'];
  for (const [type, message] of [
    ['AttributeError', "module 'steami' has no attribute 'Screen'"],
    ['ImportError', "no module named 'steami.version'"],
  ]) {
    assert.match(expliquer({ type, message, fichiers }).conseil, /steami\.py/);
    assert.doesNotMatch(expliquer({ type, message, fichiers: ['main.py'] }).conseil, /steami\.py/);
  }
});

test('a very long name or message is cut: it is whole in the output', () => {
  const long = 'x'.repeat(3000);
  assert.ok(
    expliquer({ type: 'NameError', message: `name '${long}' isn't defined` }).titre.length < 100,
  );
  assert.ok(expliquer({ type: long, message: long }).titre.length < 100);
  assert.ok(expliquer({ type: 'MaPanne', message: long }).conseil.length < 300);
});

const TRACE = (cadre, erreur = 'NameError: x') =>
  `Traceback (most recent call last):\r\n  File ${cadre}\r\n${erreur}\r\n`;
const essai = { projet: 'p1', fichiers: ['main.py', 'capteurs.py'], enMemoire: true };
const envoi = { ...essai, enMemoire: false };

test('what the console shows: the advice, and the line when it is in the project', () => {
  const dans = (lancement, cadre) => erreurExpliquee({ traceback: TRACE(cadre), lancement }).lien;
  assert.deepEqual(dans(essai, '"<stdin>", line 7, in <module>'), {
    projet: 'p1',
    fichier: 'main.py',
    ligne: 7,
  });
  assert.equal(dans(essai, '"/ram/capteurs.py", line 2').fichier, 'capteurs.py');
  assert.equal(dans(envoi, '"capteurs.py", line 2').fichier, 'capteurs.py');
  assert.equal(dans(envoi, '"main.py", line 2').fichier, 'main.py');
  // Run in memory, then Ctrl-D: this main.py is the one of the board.
  assert.equal(dans(essai, '"main.py", line 2'), null);
  // Nothing was run from here.
  assert.equal(dans(undefined, '"main.py", line 2'), null);
});

test('a line typed in the console: explained, never a line of main.py', () => {
  const r = erreurExpliquee({ traceConsole: TRACE('"<stdin>", line 1'), lancement: essai });
  assert.match(r.titre, /Nom inconnu/);
  assert.equal(r.lien, null);
});

test('nothing to explain: no error, a stop, the end of the program', () => {
  assert.equal(erreurExpliquee({ traceback: null }), null);
  for (const fin of ['KeyboardInterrupt: ', 'SystemExit: ']) {
    const traceback = TRACE('"<stdin>", line 1', fin);
    assert.equal(erreurExpliquee({ traceback, lancement: essai }), null);
  }
});
