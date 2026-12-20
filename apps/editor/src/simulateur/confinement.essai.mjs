import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';

after(arreterTout);

const CODE = "'globalThis.fuite = 1'";
// The modules of the engine, when a program takes back the import that refuses them.
const REPRENDRE = `import builtins
try:
    del builtins.__import__
except AttributeError:
    pass
import js, jsffi
print('repris')
`;

test('js and jsffi are not on the board', async () => {
  for (const instruction of [
    'import js',
    'from js import eval',
    'import jsffi',
    'from jsffi import to_js',
    "__import__('js')",
    "exec('import js')",
  ]) {
    const { fin, texte } = await lancer(instruction);
    assert.equal(fin, 'erreur', instruction);
    assert.match(texte, /\nImportError: no module named 'js(?:ffi)?'\n$/, instruction);
  }
});

test('a file js.py of the project is imported', async () => {
  const { fin, texte } = await lancer({
    'main.py': 'import js, robot\nfrom js import X\nprint(js.X, X, robot.js is js)\njs.f()\n',
    'robot.py': 'import js\n',
    'js.py': 'X = 3\ndef f():\n    return 1 / 0\n',
  });
  assert.equal(fin, 'erreur');
  assert.match(texte, /^3 3 True\n/);
  assert.match(texte, /File "js.py", line 3, in f\nZeroDivisionError/);
});

// Each of them ends in an error or gives nothing: none runs JavaScript.
for (const tentative of [
  `${REPRENDRE}js.eval(${CODE})`,
  `${REPRENDRE}js.Function(${CODE})()`,
  `${REPRENDRE}js.Function.new(${CODE})()`,
  `${REPRENDRE}js.globalThis.eval(${CODE})`,
  `${REPRENDRE}js.setTimeout(${CODE}, 0)`,
  `${REPRENDRE}js.fuite = 1`,
  `${REPRENDRE}js.Error.constructor(${CODE})()`,
  `${REPRENDRE}jsffi.to_js([1]).constructor.constructor(${CODE})()`,
  `${REPRENDRE}jsffi.to_js({'a': 1}).constructor.constructor(${CODE})()`,
  `${REPRENDRE}jsffi.to_js({'a': 1})['constructor']['constructor'](${CODE})()`,
  `${REPRENDRE}jsffi.create_proxy(lambda: 1).constructor(${CODE})()`,
  `${REPRENDRE}jsffi.to_js(print).constructor(${CODE})()`,
  `${REPRENDRE}jsffi.JsProxy.constructor(${CODE})()`,
  `import steami_sim\nsteami_sim.constructor.constructor(${CODE})()`,
  `import steami_sim\nsteami_sim.suivant.constructor(${CODE})()`,
  `import steami_sim\nsteami_sim.suivant.constructor.new(${CODE})()`,
  `import steami_sim\nsteami_sim.suivant.call.constructor(${CODE})()`,
  `import steami_sim\nsteami_sim.suivant.bind(None).constructor(${CODE})()`,
  `import steami_sim\nsteami_sim.__proto__.constructor.constructor(${CODE})()`,
  `import steami_sim\nsteami_sim['suivant']['constructor'](${CODE})()`,
  `import steami_sim\nsteami_sim.toString.constructor(${CODE})()`,
  `import _carte\n_carte._suivant.constructor(${CODE})()`,
  `import _carte\n_carte.steami_sim.suivant.constructor(${CODE})()`,
  `import steami_sim\nsteami_sim.suivant = None`,
]) {
  test(`no JavaScript from: ${tentative.replace(REPRENDRE, '(import) ').replace('\n', '; ')}`, async (t) => {
    t.after(() => delete globalThis.fuite);
    const { fin, texte } = await lancer(`${tentative}\nprint('apres')`);
    await new Promise(setImmediate);
    assert.equal(globalThis.fuite, undefined);
    assert.equal(fin, 'erreur', texte);
    assert.ok(!texte.includes('apres'), texte);
    assert.equal(texte.startsWith('repris\n'), tentative.startsWith(REPRENDRE), texte);
  });
}

test('the simulated board takes plain values only', async () => {
  for (const valeur of ['{}', '[1]', 'print', 'object()']) {
    const { fin, texte } = await lancer(`import steami_sim\nsteami_sim.broche(${valeur})`);
    assert.equal(fin, 'erreur');
    assert.match(texte, /plain values only/);
  }
});

test('the worker that runs a program has nothing to reach the network or the site', async () => {
  const banc = await lancerDansWorker("from steami import Temperature\nprint('ok')");
  await banc.attendreFin();
  assert.match(banc.texte, /ok\n$/);
  const { noms, code } = await banc.etat();
  for (const nom of ['fetch', 'eval', 'Function', 'setTimeout', 'process', 'navigator', 'self']) {
    assert.ok(!noms.includes(nom), nom);
  }
  assert.equal(code, false);
  await banc.arreter();
});
