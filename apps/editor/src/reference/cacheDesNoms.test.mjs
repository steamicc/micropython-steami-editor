import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cacheDesNoms } from './cacheDesNoms.mjs';
import { analyserTexte } from './portee.mjs';

for (const [texte, noms, membres] of [
  ['from capteurs import *\n', true, true],
  ['exec("x = 1")\n', true, true],
  ['execfile("a.py")\n', true, true],
  ['globals()["x"] = 1\n', true, true],
  ['def f():\n    return locals()\n', true, true],
  ['setattr(led, nom, 1)\n', false, true],
  ['poser = setattr\n', false, true],
  ['print(dir(led))\n', false, true],
  ['object.__setattr__(led, nom, 1)\n', false, true],
  ['config.__dict__["x"] = 1\n', false, true],
  ['import sys\nif sys.implementation.name == "cpython":\n    pass\n', false, true],
  ['import sys\nif sys.platform == "linux":\n    pass\n', false, true],
  ['import sys\nif sys.version_info > (3, 5):\n    pass\n', false, true],
  ['from sys import platform\n', false, true],
  ['import builtins\nbuiltins.setattr(b, nom, 1)\n', false, true],
  ['import builtins\nbuiltins.exec("x = 1")\n', true, true],
  ['from sys import (\n    platform,\n)\n', false, true],
  // Nothing hidden.
  ['', false, false],
  ['import sys\nsys.exit()\n', false, false],
  ['dir = 3\nprint(dir)\n', false, false],
  // Whose exec? Nobody is sure.
  ['curseur.exec("SELECT 1")\n', false, true],
  ['# exec() and setattr() are not used\nx = "globals() import *"\n', false, false],
  ['from capteurs import lire\n', false, false],
]) {
  test(`${JSON.stringify(texte)}: ${noms}, ${membres}`, () => {
    assert.deepEqual(cacheDesNoms(analyserTexte(texte)), { noms, membres });
  });
}

test('read once for each analysis', () => {
  const analyse = analyserTexte('exec("x = 1")\n');
  assert.equal(cacheDesNoms(analyse), cacheDesNoms(analyse));
});
