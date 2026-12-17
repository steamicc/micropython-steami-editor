import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, unzipSync } from 'fflate';
import { lireFichiersCarte, lisible, zipFichiersCarte } from './sauvegarde.mjs';

// A fake REPL over a fake /flash: { nom: contenu | { dossier: true } }.
function fauxRepl(flash) {
  const lus = [];
  return {
    lus,
    async listerFichiers(dossier) {
      assert.equal(dossier, '/flash');
      return Object.entries(flash).map(([nom, v]) => ({
        nom,
        taille: v.dossier ? 0 : v.length,
        dossier: Boolean(v.dossier),
      }));
    },
    async lireFichier(chemin) {
      lus.push(chemin);
      return strToU8(flash[chemin.replace('/flash/', '')]);
    },
  };
}

test('names the REPL refuses are not readable', () => {
  assert.equal(lisible('main.py'), true);
  assert.equal(lisible('jacdac.mpy'), true);
  assert.equal(lisible('mes notes.txt'), false);
  assert.equal(lisible('donnée.csv'), false);
  assert.equal(lisible('main.py.steami-bak'), false);
  assert.equal(lisible('MAIN.PY.STEAMI-TMP'), false);
});

test('the files of the root are read, folders and odd names are named', async () => {
  const repl = fauxRepl({
    'main.py': 'print("°")',
    'pins.py': 'P0 = 0',
    lib: { dossier: true },
    'mes notes.txt': 'x',
    'main.py.steami-bak': 'ancien',
  });
  const { fichiers, ignores } = await lireFichiersCarte(repl);
  assert.deepEqual(
    fichiers.map((f) => f.nom),
    ['main.py', 'pins.py'],
  );
  assert.deepEqual(repl.lus, ['/flash/main.py', '/flash/pins.py']);
  // The working files of a write are not the student's: not named.
  assert.deepEqual(ignores, ['lib', 'mes notes.txt']);
});

test('the zip holds every file as read', async () => {
  const { fichiers } = await lireFichiersCarte(
    fauxRepl({ 'main.py': 'print("°")', 'data.csv': '1,2' }),
  );
  const zip = unzipSync(zipFichiersCarte(fichiers));
  assert.deepEqual(Object.keys(zip).sort(), ['data.csv', 'main.py']);
  assert.equal(new TextDecoder().decode(zip['main.py']), 'print("°")');
});

test('an error of the board goes up to the caller', async () => {
  const repl = {
    listerFichiers: async () => {
      throw new Error('carte muette');
    },
  };
  await assert.rejects(lireFichiersCarte(repl), /carte muette/);
});

test('cancelled during a file: the next one is not read and nothing is given', async () => {
  const repl = fauxRepl({ 'a.py': 'a', 'b.py': 'b' });
  const abandon = new AbortController();
  const lecture = lireFichiersCarte(repl, {
    signal: abandon.signal,
    surEtape: () => abandon.abort(),
  });
  await assert.rejects(lecture, { name: 'AbortError' });
  assert.deepEqual(repl.lus, ['/flash/a.py']);
});
