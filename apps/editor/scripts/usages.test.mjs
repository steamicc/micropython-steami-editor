import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from '../src/reference/fausseApi.mjs';
import { compterUsages } from './usages.mjs';

const compter = (...programmes) => compterUsages(programmes, fausseApi());

test('a name counts once for a program, the most used first', () => {
  const un = 'from steami import Screen\necran = Screen()\necran.show()\necran.show()\n';
  const deux = `${un}ecran.title('a')\n`;
  assert.deepEqual(compter(un, deux), {
    'module steami': { Screen: 2 },
    modules: { steami: 2 },
    'objet steami.Screen': { show: 2, title: 1 },
  });
  assert.deepEqual(Object.keys(compter(deux, un)['objet steami.Screen']), ['show', 'title']);
});

test('the constants of a class, the methods of an object, a module, a text', () => {
  assert.deepEqual(
    compter(
      "from steami import Led\nimport random\nled = Led()\nled.on(Led.RED)\n'a'.upper()\nrandom.randint(1, 2)",
    ),
    {
      'classe steami.Led': { RED: 1 },
      'module random': { randint: 1 },
      'module steami': { Led: 1 },
      modules: { random: 1, steami: 1 },
      'objet .str': { upper: 1 },
      'objet steami.Led': { on: 1 },
    },
  );
});

test('what the API does not have is left out', () => {
  assert.deepEqual(compter('import random\nrandom.inconnu()\nautre.chose()'), {
    modules: { random: 1 },
  });
});

test('a module counts in every form of import, once for a program', () => {
  assert.deepEqual(
    compter(
      'import random as r, steami\nimport random\nfrom steami_screen.const import (\n    RED,\n)\n' +
        'import outils\nfrom . import steami\nfrom autre import random\n',
      'def f():\n    from random import randint as steami\n',
    ).modules,
    { random: 2, steami: 1, steami_screen: 1 },
  );
  assert.deepEqual(compter('from . import steami\nfrom autre import random as steami\n'), {});
});
