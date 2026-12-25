// The marks of the observation (observation/marques.mjs) on the examples, with the real
// engine: the marked programs compile, keep their lines, and print the same.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { NOM_MARQUE, ligneObservable, marquer } from '../observation/marques.mjs';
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

// main.py run as it is, then marked: what it prints, and how many marks ran.
async function comparer(fichiers, nom) {
  const { contenu } = fichiers.find((f) => f.nom === 'main.py');
  const { marquee } = toutMarquer(contenu, nom);
  assert.notEqual(marquee, contenu, nom);
  // The board does not give the function yet. It counts its calls, printed after the program.
  const executer = async (principal) => {
    const source = `import builtins; _appels = []; builtins.${NOM_MARQUE} = lambda n, a=None, b=None, c=None, d=None: _appels.append(n)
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
