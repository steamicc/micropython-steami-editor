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
      const sans = marquee.replace(/_steami_pt\(\d+\); |; _steami_pt\(-\d+\)/g, '');
      assert.equal(sans, contenu, chemin);
      marques += lignes.size;
    }
  }
  assert.ok(marques > 1000, `${marques} lines marked`);
});

test('a marked program prints the same', async () => {
  // On the first line of both runs: the board does not give the function yet.
  const fonction = `import builtins; builtins.${NOM_MARQUE} = lambda n: None\n`;
  const executer = async (fichiers, principal) => {
    const { fin, texte } = await lancer(
      fichiers.map((f) => (f.nom === 'main.py' ? { ...f, contenu: `${fonction}${principal}` } : f)),
    );
    return { fin, texte };
  };
  for (const id of COMPARES) {
    const fichiers = await fichiersDe(id);
    const { contenu } = fichiers.find((f) => f.nom === 'main.py');
    const { marquee } = toutMarquer(contenu, id);
    assert.notEqual(marquee, contenu, id);
    const attendu = await executer(fichiers, contenu);
    assert.equal(attendu.fin, 'normale', `${id}: ${attendu.texte}`);
    assert.deepEqual(await executer(fichiers, marquee), attendu, id);
  }
});
