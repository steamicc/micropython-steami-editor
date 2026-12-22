import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { ABSENTS, NATIFS } from '../src/reference/python.mjs';
import { REGLAGES, fichiersDe, lirePyright, typesDeLaCarte } from './pyright.mjs';

// What a visitor downloads: the checker and all its types.
const POIDS_MAX = 700_000;

test('the checker and its types: those that the recipe builds, and small', async () => {
  const { 'pyright.worker.js': worker, 'micropython.json': types } = await lirePyright();
  const poids = [worker, types].map((octets) => gzipSync(octets, { level: 9 }).length);
  assert.ok(poids[0] + poids[1] <= POIDS_MAX, `${poids}`);
});

test('its texts are codes, with their values', async () => {
  const worker = await readFile(new URL('../pyright/pyright.worker.js', import.meta.url), 'utf8');
  assert.match(worker, /symbolIsUndefined\|\{name\}/);
  assert.doesNotMatch(worker, /is not defined/);
});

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
const types = typesDeLaCarte(api);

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

test('the modules of MicroPython keep their types', async () => {
  assert.equal(types['/typeshed/stdlib/machine.pyi'], undefined);
  const { 'micropython.json': lus } = await lirePyright();
  const fichiers = fichiersDe(JSON.parse(lus), api);
  assert.match(fichiers['/typeshed/stdlib/machine.pyi'], /class Pin/);
  assert.doesNotMatch(fichiers['/typeshed/stdlib/bluetooth.pyi'], /class BLE/);
  assert.deepEqual(JSON.parse(fichiers['/src/pyrightconfig.json']), REGLAGES);
});

test('Python has the names of MicroPython only', async () => {
  const { 'micropython.json': lus } = await lirePyright();
  const texte = fichiersDe(JSON.parse(lus), api)['/typeshed/stdlib/builtins.pyi'];
  const declares = [...texte.matchAll(/^(?:class|def) (\w+)|^(\w+):/gm)].map((m) => m[1] ?? m[2]);
  // The types of the types, and what the compiler knows.
  const autres = /^(else|_\w+|function|Const_T|const|uint|ptr\d*)$/;
  assert.deepEqual(
    declares.filter((nom) => !NATIFS.has(nom) && !autres.test(nom)),
    [],
  );
  assert.ok(declares.includes('OSError') && declares.includes('print'));
  // Nothing is left of what was taken away.
  assert.doesNotMatch(texte, /^@.*\n(?!@|async def|def|class)/m);
  assert.ok(Object.keys(ABSENTS).every((nom) => !NATIFS.has(nom)));
});
