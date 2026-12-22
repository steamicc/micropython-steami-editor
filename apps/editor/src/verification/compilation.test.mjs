import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { creerCompilateur, estDansLeSens } from './compilation.mjs';
import { sansCodeMachine } from '../simulateur/codeMachine.mjs';

const mp = await loadMicroPython({ stdout() {}, stderr() {} });
const compiler = creerCompilateur(mp);

test('compiles without running', () => {
  assert.equal(compiler("import machine_absente\nraise ValueError('lance')\n"), null);
});

test('a refusal: its line and its kind', () => {
  assert.deepEqual(compiler('x = 3\nif x > 2\n    print(x)\n'), {
    ligne: 2,
    type: 'SyntaxError',
    message: 'invalid syntax',
  });
  assert.equal(compiler('x = 1\n  y = 2\n').type, 'IndentationError');
});

test('a refusal of the meaning comes once everything is read', () => {
  assert.equal(estDansLeSens(compiler('x = 1\nreturn x\n')), true);
  assert.equal(estDansLeSens(compiler('if x\n    pass\n')), false);
});

test('machine code is not a mistake', () => {
  assert.equal(compiler('@micropython.native\ndef f():\n    return 1\n'), null);
  assert.equal(compiler('@micropython.asm_thumb\ndef f():\n    nop()\n'), null);
});

test('a program that MicroPython cannot read does not stop the next one', () => {
  compiler('('.repeat(20000));
  assert.equal(compiler('x = 1\n'), null);
  assert.equal(compiler(''), null);
});

test('the neutralisation keeps the number of lines', () => {
  const texte = '@micropython.viper\ndef f():\n    pass\n';
  assert.equal(sansCodeMachine(texte), '\ndef f():\n    pass\n');
});

test('an error of the engine itself is reported', () => {
  const casse = creerCompilateur({
    globals: { set() {} },
    runPython() {
      throw new TypeError('moteur');
    },
  });
  assert.throws(() => casse('x = 1\n'), TypeError);
});
