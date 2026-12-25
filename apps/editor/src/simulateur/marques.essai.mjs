// The marks of the observation (observation/marques.mjs) on the examples, with the real
// engine: the marked programs compile, keep their lines, and print the same.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { NOM_MARQUE, ligneObservable, marquagePas, marquer } from '../observation/marques.mjs';
import { creerCompilateur } from '../verification/compilation.mjs';
import { charger, lancer } from './banc.mjs';

const EXEMPLES = new URL('../../public/exemples/', import.meta.url);
const lire = async (chemin) => JSON.parse(await readFile(new URL(chemin, EXEMPLES), 'utf8'));
const fichiersDe = async (id) => (await lire(`${id}.json`)).fichiers;

// Programs that end by themselves, without a press, and print the same at each run. In the
// order of the catalogue.
const COMPARES = [
  'inovmicro/i10-texte-ecran',
  'bases/boucles-imbriquees',
  'bases/texte',
  'bases/erreurs',
  'bases/code-secret',
  'microphone/echantillons',
  'ecran/premier-programme',
  'ecran/texte',
  'ecran/formes',
  'ecran/couleurs',
  'communication/i2c-interne',
  'communication/i2c-externe',
  'communication/spi2',
  'mcp23009e/i2c-scan',
  'communication/jacdac',
  'stockage/lire-configuration',
  'stockage/modifier-configuration-v1c',
  'stockage/calibration-appliquee',
  'carte/version',
  'carte/forcer-release',
];

// The source with every line that can be observed marked.
function toutMarquer(source, nom) {
  const lignes = new Set();
  const nombre = source.split('\n').length;
  for (let n = 1; n <= nombre; n++) {
    const { ligne, refus } = ligneObservable(source, n);
    assert.notEqual(refus, 'syntaxe', nom);
    if (ligne) lignes.add(ligne);
  }
  return { marquee: marquer(source, lignes), lignes };
}

test('every example compiles with all its lines marked', async () => {
  const { loadMicroPython } = await charger();
  const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
  const { exemples } = await lire('index.json');
  let marques = 0;
  for (const { id } of exemples) {
    for (const { nom, contenu } of await fichiersDe(id)) {
      if (!nom.endsWith('.py') || compiler(contenu)) continue;
      const chemin = `${id}: ${nom}`;
      const { marquee, lignes } = toutMarquer(contenu, chemin);
      assert.equal(compiler(marquee), null, chemin);
      // Without its marks, each line is the one of the program.
      const sans = marquee.replace(/_steami_pt\(\d+\); |; _steami_pt\(-\d+(?:, \w+)*\)/g, '');
      assert.equal(sans, contenu, chemin);
      marques += lignes.size;
    }
  }
  assert.ok(marques > 1000, `${marques} lines marked`);
});

// The two ways to mark a whole program.
const uneAUne = (source, nom) => toutMarquer(source, nom).marquee;
const pasAPas = (source) => marquagePas(source).source;

// The step by step also marks inside the headers: the lines are still there.
test('every example compiles when marked for the step by step', async () => {
  const { loadMicroPython } = await charger();
  const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
  const { exemples } = await lire('index.json');
  let marques = 0;
  for (const { id } of exemples) {
    for (const { nom, contenu } of await fichiersDe(id)) {
      if (!nom.endsWith('.py') || compiler(contenu)) continue;
      const pas = marquagePas(contenu);
      if (!pas) continue;
      const chemin = `${id}: ${nom}`;
      assert.equal(compiler(pas.source), null, chemin);
      assert.equal(pas.source.split('\n').length, contenu.split('\n').length, chemin);
      marques += pas.lignes.length;
    }
  }
  assert.ok(marques > 1000, `${marques} lines marked`);
});

// main.py run as it is, then marked: what it prints, and how many marks ran.
async function comparer(fichiers, nom, marquerTout = uneAUne) {
  const { contenu } = fichiers.find((f) => f.nom === 'main.py');
  const marquee = marquerTout(contenu, nom);
  assert.notEqual(marquee, contenu, nom);
  // The board does not give the function yet. It counts its calls, printed after the program.
  const executer = async (principal) => {
    const source = `import builtins; _appels = []; builtins.${NOM_MARQUE} = lambda n, a=None, b=None, c=None, d=None: _appels.append(n); builtins.${NOM_MARQUE}r = lambda n, v=None: v
${principal}
print(len(_appels))
`;
    const { fin, texte } = await lancer(
      fichiers.map((f) => (f.nom === 'main.py' ? { ...f, contenu: source } : f)),
    );
    assert.equal(fin, 'normale', `${nom}: ${texte}`);
    const lignes = texte.trimEnd().split('\n');
    const appels = Number(lignes.pop());
    return { texte: lignes.join('\n'), appels };
  };
  const attendu = await executer(contenu);
  const obtenu = await executer(marquee);
  assert.equal(obtenu.texte, attendu.texte, nom);
  assert.equal(attendu.appels, 0, nom);
  assert.ok(obtenu.appels > 0, `${nom}: no mark ran`);
  return obtenu;
}

for (const id of COMPARES) {
  test(`${id} prints the same when marked`, async () => {
    await comparer(await fichiersDe(id), id);
  });
  test(`${id} prints the same when marked for the step by step`, async () => {
    await comparer(await fichiersDe(id), id, pasAPas);
  });
}

test('a variable deleted by a function of the program: no error added', async () => {
  const contenu = `def effacer():
    global x
    del x

def dehors():
    def dedans():
        nonlocal y
        del y
    y = 1; dedans()

x = 1; effacer()
dehors()
print('fin')
`;
  const { texte } = await comparer([{ nom: 'main.py', contenu }], 'del');
  assert.equal(texte, 'fin');
});

test('a marked generator yields the same values', async () => {
  const contenu = `def compter():
    n = 0
    while n < 3:
        yield n
        n += 1
    yield from (7, 8)

print(list(compter()))
`;
  const { texte, appels } = await comparer([{ nom: 'main.py', contenu }], 'generator');
  assert.match(texte, /\[0, 1, 2, 7, 8\]$/);
  // Two calls for each statement that runs, the yields included.
  assert.equal(appels, 18);
});

// The forms of a header that the examples may not have.
const FORMES = `"""Doc."""
def f(x): "doc"; return x
class A: v = 1
n = 0
if(n): print('a')
elif(n == 0): n = 0
else: n = 1
while n < 2: n += 1
while (m := n - 2):
    break
while n := n - 1:
    pass
for i in(1, 2): print(i)
for i in 1, 2:
    continue
for a, b in ((1, 2),
             (3, 4)):
    print(a, b)
if (n
        and n):
    pass
elif not n: print(f(n))
for i in range(2):
    print([j for j in range(i) if j], (lambda: 1)(), 2 if i else 3)
for i in range(2): pass
def g():
    if (yield 0):
        pass
    for v in (yield 1):
        print(v)
h = g(); next(h); h.send(1)
try: h.send((5,))
except StopIteration: print('stop')
finally: print(n, i, A.v)
`;

test('the forms of a header print the same when marked for the step by step', async () => {
  await comparer([{ nom: 'main.py', contenu: FORMES }], 'forms', pasAPas);
});

// What a marked range or dead body would change: each case prints what it gives.
const PARCOURS = `from micropython import const
DEBUG = const(0)
a, b, duree = 7, 2, 0.5
for i in range(a / b): print(i)
for i in range(a / b):
    print(i)
for i in range(duree * 10):
    print(i)
for i in range(0, a / b):
    print(i)
for i in range(0.5, 3):
    print(i)
for i in range(0, 1.5, 1):
    print(i)
for i in range(3000000000, 3000000002):
    print(i)
for args in (('a',), (3, None)):
    try:
        for i in range(args[-1]):
            print(i)
    except TypeError as e:
        print(e)
def fin(): print('end'); return 2
def debut(): print('start'); return 0
for i in range(debut(), fin()):
    print(i)
def f():
    if False:
        yield 1
    return 3
print(f())
def g():
    n = 5
    if DEBUG:
        n = 1
    while 0:
        n = 2
    print(n)
g()
if False:
    return
def range(n): return 'mine'
for i in range(2):
    print(i)
`;

test('ranges and dead bodies behave the same when marked for the step by step', async () => {
  await comparer([{ nom: 'main.py', contenu: PARCOURS }], 'ranges', pasAPas);
});
