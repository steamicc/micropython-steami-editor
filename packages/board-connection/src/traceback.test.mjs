import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyserTraceback } from './traceback.mjs';

// mp_obj_print_exception (py/obj.c): a header, one line per frame, then the error.
const trace = (cadres, erreur) =>
  ['Traceback (most recent call last):', ...cadres.map((c) => `  File ${c}`), erreur, ''].join(
    '\r\n',
  );
const PROJET = ['main.py', 'capteurs.py', 'device.py', 'mesures.csv'];

test('<stdin> is main.py, for a run', () => {
  const texte =
    "Traceback (most recent call last):\n  File \"<stdin>\", line 7, in <module>\nNameError: name 'ecran2' isn't defined";
  assert.deepEqual(analyserTraceback(texte, PROJET), {
    fichier: 'main.py',
    ligne: 7,
    type: 'NameError',
    message: "name 'ecran2' isn't defined",
  });
});

test('<stdin> is nothing of the project, for a line of the console', () => {
  const texte = trace(['"<stdin>", line 1, in <module>'], 'NameError: x');
  const { fichier, ligne, type } = analyserTraceback(texte, PROJET, { stdin: null });
  assert.deepEqual({ fichier, ligne, type }, { fichier: null, ligne: null, type: 'NameError' });
  // But a function of the project called from there is.
  const appel = trace(
    ['"<stdin>", line 1, in <module>', '"/ram/capteurs.py", line 4, in lire'],
    'ValueError: x',
  );
  assert.equal(analyserTraceback(appel, PROJET, { stdin: null }).fichier, 'capteurs.py');
});

test('the last frame of the project, not the module of the board after it', () => {
  const texte = trace(
    [
      '"<stdin>", line 2, in <module>',
      '"capteurs.py", line 3, in lire',
      '"steami/device.py", line 88, in __init__',
      '"bme280/device.py", line 12, in _read',
    ],
    'OSError: [Errno 19] ENODEV',
  );
  const { fichier, ligne } = analyserTraceback(texte, PROJET);
  assert.deepEqual([fichier, ligne], ['capteurs.py', 3]);
});

for (const [chemin, attendu] of [
  ['capteurs.py', 'capteurs.py'],
  ['/ram/capteurs.py', 'capteurs.py'],
  ['/flash/capteurs.py', 'capteurs.py'],
  // /flash is FAT: import Capteurs finds capteurs.py.
  ['/flash/Capteurs.py', 'capteurs.py'],
  ['/flash/lib/capteurs.py', null],
  ['steami/device.py', null],
  ['autre.py', null],
  ['<string>', null],
]) {
  test(`${chemin}: ${attendu ?? 'not in the project'}`, () => {
    const r = analyserTraceback(trace([`"${chemin}", line 3, in lire`], 'ValueError: x'), PROJET);
    assert.equal(r.fichier, attendu);
    assert.equal(r.ligne, attendu && 3);
  });
}

test('only the folder where the project runs', () => {
  const texte = trace(['"capteurs.py", line 3'], 'ValueError: x');
  assert.equal(analyserTraceback(texte, PROJET, { dossiers: ['/ram'] }).fichier, null);
  assert.equal(analyserTraceback(texte, PROJET, { dossiers: ['', '/flash'] }).ligne, 3);
});

test('a syntax error has no block name (parse.c)', () => {
  const texte = trace(
    ['"<stdin>", line 1, in <module>', '"/ram/capteurs.py", line 12'],
    'SyntaxError: invalid syntax',
  );
  const { fichier, ligne, type } = analyserTraceback(texte, PROJET);
  assert.deepEqual([fichier, ligne, type], ['capteurs.py', 12, 'SyntaxError']);
});

test('several traces: the last one counts', () => {
  const texte =
    trace(['"<stdin>", line 2, in <module>'], 'ValueError: a') +
    'suite\r\n' +
    trace(['"<stdin>", line 9, in <module>'], 'KeyError: b');
  const { ligne, type, message } = analyserTraceback(texte, PROJET);
  assert.deepEqual([ligne, type, message], [9, 'KeyError', 'b']);
});

test('no message, or several lines of it', () => {
  const cadre = ['"<stdin>", line 2, in <module>'];
  assert.equal(analyserTraceback(trace(cadre, 'AssertionError: '), PROJET).message, '');
  assert.equal(analyserTraceback(trace(cadre, 'MaPanne: a\r\nb'), PROJET).message, 'a\nb');
});

// Without a frame, the header is not printed: the memory was already full when
// the program was read, for example.
test('an error without any trace is one too, alone in the text', () => {
  const texte = 'MemoryError: memory allocation failed, allocating 4096 bytes\r\n';
  assert.deepEqual(analyserTraceback(texte, PROJET), {
    fichier: null,
    ligne: null,
    type: 'MemoryError',
    message: 'memory allocation failed, allocating 4096 bytes',
  });
});

test('no trace, or one whose end is missing: null', () => {
  for (const texte of [
    '',
    null,
    'bonjour\r\n',
    'Temperature: 20\r\n',
    'bonjour\r\nValueError: x\r\n',
    'Traceback (most recent call last):\r\n',
    'Traceback (most recent call last):\r\n  File "<stdin>", line 7, in <module>\r\n',
    'Traceback (most recent call last):\r\n  File "<stdin>", line 7, in <module>\r\nNameErr',
  ]) {
    assert.equal(analyserTraceback(texte, PROJET), null, texte);
  }
});
