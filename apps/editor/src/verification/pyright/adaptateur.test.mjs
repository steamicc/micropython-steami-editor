import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { ouvrirBanc } from '../banc.mjs';
import { REGLAGES } from './reglages.mjs';

const banc = ouvrirBanc();
after(() => banc.arreter());

const seul = (contenu) => ({ nom: 'main.py', contenu, fichiers: [] });
const avec = (contenu, mesure) => ({
  nom: 'main.py',
  contenu,
  fichiers: [
    { nom: 'main.py', contenu: 'old = text' },
    { nom: 'mesure.py', contenu: mesure },
    { nom: 'data.csv', contenu: '1;2' },
  ],
});
const vus = (constats) => constats.map(({ sorte, nom }) => [sorte, nom]);

test('a name that nothing gives, at its place after an accent and an emoji', async () => {
  const contenu = "x = 'é😀'; pritn(x)\n";
  const [erreur, ...autres] = await banc.analyser(seul(contenu));
  assert.deepEqual(autres, []);
  const { sorte, nom, de, a } = erreur;
  assert.deepEqual([sorte, nom], ['nom', 'pritn']);
  assert.equal(contenu.slice(de, a), 'pritn');
});

test('a mistake of writing; the places are right with Windows line endings', async () => {
  const contenu = "x = 1\r\nprint('a'\r\n";
  const [erreur] = await banc.analyser(seul(contenu));
  assert.deepEqual([erreur.sorte, erreur.nom], ['signeOuvert', undefined]);
  assert.equal(contenu.slice(erreur.de, erreur.a), '(');
});

test('the board and MicroPython', async () => {
  const texte =
    'from steami import Led\nimport time\nfrom bme280 import BME280\n' +
    'Led().onn()\ntime.slep(1)\nBME280().any_name()\n';
  assert.deepEqual(vus(await banc.analyser(seul(texte))), [
    ['membre', 'onn'],
    ['membre', 'slep'],
  ]);
});

test('the Jacdac logger can be replaced, as in FizziQ', async () => {
  const texte = 'import jacdac\njacdac._say = lambda *_: None\n';
  assert.deepEqual(await banc.analyser(seul(texte)), []);
});

test('the other files of the project: changed, those of another project, taken away', async () => {
  const texte = 'import mesure\nmesure.lir()\n';
  const inconnu = [['membre', 'lir']];
  assert.deepEqual(vus(await banc.analyser(avec(texte, 'def lire(): pass\n'))), inconnu);
  assert.deepEqual(vus(await banc.analyser(avec(texte, 'def lir(): pass\n'))), []);
  assert.deepEqual(vus(await banc.analyser(avec(texte, 'x = 1\n'))), inconnu);
  // Without its file, nobody knows the module.
  assert.deepEqual(vus(await banc.analyser(seul(texte))), []);
});

test('a file of the project cannot take the names of Python away', async () => {
  const fichiers = [{ nom: '__builtins__.py', contenu: 'x = 1\n' }];
  assert.deepEqual(await banc.analyser({ ...seul('print(len([]))\n'), fichiers }), []);
});

test('only the latest request is answered', async () => {
  const [une, deux, trois] = await Promise.all(
    ['aa()\n', 'bb()\n', 'cc()\n'].map((texte) => banc.analyser(seul(texte))),
  );
  assert.deepEqual([une, deux], [null, null]);
  assert.deepEqual(vus(trois), [['nom', 'cc']]);
});

// [program, kind]: each code of codes.mjs, from Pyright itself.
for (const [texte, sorte] of [
  ['pritn(1)\n', 'nom'],
  ['import time\ntime.slep(1)\n', 'membre'],
  ['x = "a"\nx.uper()\n', 'membre'],
  ['from steami import Ledd\n', 'import'],
  ["print('a'\n", 'signeOuvert'],
  ['t = [1\n', 'signeOuvert'],
  ['d = {1\n', 'signeOuvert'],
  ['x = 1\nif x\n    pass\n', 'deuxPoints'],
  ["x = 'a\n", 'texteSansFin'],
  ["x = f'a\n", 'texteSansFin'],
  ['x = 1 2\n', 'finDeLigne'],
  ['else:\n    pass\n', 'expression'],
  ['if True:\nx = 1\n', 'bloc'],
  ['x = 1\n  y = 2\n', 'decalageEnTrop'],
  ['if True:\n    x = 1\n  y = 2\n', 'decalageSansBloc'],
  ['if True:\n    if True:\n\tx = 1\n', 'tabulations'],
  ['try:\n    pass\nx = 1\n', 'trySeul'],
  ['return 1\n', 'horsFonction'],
  ['yield 1\n', 'horsFonction'],
  ['break\n', 'horsBoucle'],
  ['continue\n', 'horsBoucle'],
  ['def f(a, a):\n    pass\n', 'autre'],
]) {
  test(`${sorte}: ${JSON.stringify(texte)}`, async () => {
    const [premier] = await banc.analyser(seul(texte));
    assert.equal(premier?.sorte, sorte);
  });
}

test('what is neither a mistake of writing nor an unknown name is not a finding', async () => {
  const texte =
    'from steami import Led\nimport inconnu\nled = Led()\nled.compteur = 3\nx = None\nx = 3 + "a"\n';
  assert.deepEqual(await banc.analyser(seul(texte)), []);
});

test('its settings: two rules, the Python that is the closest to MicroPython', () => {
  const { reportUndefinedVariable, reportAttributeAccessIssue } = REGLAGES;
  assert.deepEqual([reportUndefinedVariable, reportAttributeAccessIssue], ['error', 'error']);
  assert.deepEqual([REGLAGES.typeCheckingMode, REGLAGES.pythonVersion], ['off', '3.8']);
});
