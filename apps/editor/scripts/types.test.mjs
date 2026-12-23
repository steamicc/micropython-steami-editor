import assert from 'node:assert/strict';
import test from 'node:test';
import { existeDansPython } from '../src/reference/nomsDeLaCarte.mjs';
import { lirePyright } from './pyright.mjs';
import { typesDe } from './types.mjs';

const api = {
  modules: {
    steami: {
      source: 'lib',
      classes: {
        Led: { methodes: { on: [] }, constantes: ['RED'] },
        Vector: { proprietes: ['x'] },
        BoardError: {},
        Chip: { methodes: { nom: [], lire: [] }, types: { nom: { retour: ['str'] } } },
      },
      instances: { Steami: { methodes: { release: [] } } },
      fonctions: { tone: [] },
      constantes: ['PAD_P24'],
    },
    bme280: { source: 'lib', classes: { BME280: { methodes: { temperature: [] } } } },
    machine: { source: 'micropython', classes: {} },
  },
};
const { 'micropython.json': lus } = await lirePyright();
const micropython = JSON.parse(lus);
const types = typesDe(micropython, api);

test('steami is described whole; a Vector takes any name', () => {
  const texte = types['/typeshed/stdlib/steami.pyi'];
  assert.match(texte, /^class Led:$/m);
  assert.match(texte, /def on\(self, \*a: Any, \*\*k: Any\) -> Any/);
  assert.match(texte, /def nom\(self, \*a: Any, \*\*k: Any\) -> str/);
  assert.match(texte, /^class BoardError\(Exception\):$/m);
  assert.match(texte, /^Steami: _Steami$/m);
  assert.match(texte, /^def tone\(/m);
  assert.match(texte, /^PAD_P24: Any$/m);
  assert.equal(texte.match(/__getattr__/g).length, 1);
});

test('the other modules of the library take any name, in their classes too', () => {
  assert.equal(types['/typeshed/stdlib/bme280.pyi'].match(/__getattr__/g).length, 2);
  assert.match(types['/typeshed/stdlib/aioble.pyi'], /__getattr__/);
  assert.match(types['/typeshed/stdlib/bluetooth.pyi'], /__getattr__/);
});

test('the modules of MicroPython keep their types', () => {
  assert.equal(types['/typeshed/stdlib/machine.pyi'], micropython['/typeshed/stdlib/machine.pyi']);
  assert.doesNotMatch(types['/typeshed/stdlib/bluetooth.pyi'], /class BLE/);
});

test('a module whose names are all known has these names only', () => {
  const machine = { source: 'micropython', classes: {}, noms: ['Pin', 'mem8', 'reset', 'truc'] };
  const chemin = '/typeshed/stdlib/machine.pyi';
  const complets = typesDe(micropython, { modules: { machine } });
  const texte = complets[chemin];
  assert.match(micropython[chemin], /^class I2S\b[^]*^IDLE: |^IDLE: [^]*^class I2S\b/m);
  assert.doesNotMatch(texte, /^(class I2S|IDLE:|def freq)\b/m);
  assert.match(texte, /^class Pin\b/m);
  assert.match(texte, /^def reset\(/m);
  // freq() goes with its decorators.
  const surcharges = (t) => t.match(/^@overload$/gm)?.length ?? 0;
  const deFreq = micropython[chemin].match(/^def freq\b/gm).length;
  assert.ok(deFreq > 1 && surcharges(micropython[chemin]) - surcharges(texte) >= deFreq);
  // Without a type.
  assert.match(texte, /^truc: Any$/m);
  // What the types use among themselves.
  assert.match(texte, /^_PinLike: TypeAlias/m);
  assert.match(texte, /^ID_T: TypeAlias/m);
  // Nothing is left of what was taken away.
  assert.doesNotMatch(texte, /^@.*\n(?!@|async def|def|class)/m);
  const autres = Object.keys(complets).filter((c) => complets[c] !== micropython[c]);
  assert.ok(!autres.includes('/typeshed/stdlib/time.pyi'));
});

test('the types are those of any checker', () => {
  for (const [chemin, texte] of Object.entries(types)) {
    assert.match(chemin, /\.pyi$|\/VERSIONS$/);
    assert.doesNotMatch(texte, /pyright/i, chemin);
  }
});

test('Python has the names of MicroPython only', () => {
  const texte = types['/typeshed/stdlib/builtins.pyi'];
  const declares = [...texte.matchAll(/^(?:class|def) (\w+)|^(\w+):/gm)].map((m) => m[1] ?? m[2]);
  // The types of the types, and what the compiler knows.
  const autres = /^(else|_\w+|function|Const_T|const|uint|ptr\d*)$/;
  assert.deepEqual(
    declares.filter((nom) => !existeDansPython(nom) && !autres.test(nom)),
    [],
  );
  assert.ok(declares.includes('OSError') && declares.includes('print'));
  // Nothing is left of what was taken away.
  assert.doesNotMatch(texte, /^@.*\n(?!@|async def|def|class)/m);
});
