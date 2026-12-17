import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strToU8, unzipSync } from 'fflate';
import { ErreurDelai } from '@steamicc/board-connection/repl';
import { lireFichiersCarte, lisible, reparer, zipFichiersCarte } from './sauvegarde.mjs';

// A fake REPL over a fake /flash: { nom: contenu | { dossier: true } }.
function fauxRepl(flash) {
  const lus = [];
  return {
    lus,
    executer: async () => ({ erreur: null, arrete: false }),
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
    executer: async () => ({ erreur: null, arrete: false }),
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

// The Python of the repair, run by CPython over a folder in place of /flash.
const python = spawnSync('python3', ['--version']).status === 0;
test('the repair of /flash keeps every content the student had', { skip: !python }, async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'flash-'));
  t.after(() => rmSync(dossier, { recursive: true }));
  const fichiers = {
    'seul.py.steami-bak': 'seul',
    'coupe.py.steami-bak': 'ancien',
    'coupe.py.steami-tmp': 'nouveau',
    'fini.py': 'nouveau',
    'fini.py.steami-bak': 'ancien',
    'neuf.py.steami-tmp': 'à moitié',
    'GROS.PY.STEAMI-BAK': 'gros',
    'lib.steami-bak': 'sous un dossier',
    '.steami-bak': 'sans nom',
    'main.py.bak': 'à l’élève',
  };
  for (const [nom, contenu] of Object.entries(fichiers)) writeFileSync(join(dossier, nom), contenu);
  mkdirSync(join(dossier, 'lib'));
  mkdirSync(join(dossier, 'd.steami-tmp'));
  const remis = [];
  await reparer({
    signalerRemis: (noms) => remis.push(...noms),
    async executer(code, { surSortie }) {
      const r = spawnSync('python3', ['-I', '-c', code.replaceAll('/flash', dossier)]);
      surSortie(String(r.stdout));
      return { erreur: r.status === 0 ? null : String(r.stderr), arrete: false };
    },
  });
  assert.deepEqual(remis.sort(), ['GROS.PY', 'coupe.py', 'seul.py']);
  const restes = {};
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    restes[nom] = statSync(chemin).isDirectory() ? null : readFileSync(chemin, 'utf8');
  }
  assert.deepEqual(restes, {
    'seul.py': 'seul',
    'coupe.py': 'ancien',
    'fini.py': 'nouveau',
    'GROS.PY': 'gros',
    lib: null,
    'lib.steami-bak': 'sous un dossier',
    'd.steami-tmp': null,
    '.steami-bak': 'sans nom',
    'main.py.bak': 'à l’élève',
  });
});

// The folder of /flash is full: a name that comes back needs a free entry.
test(
  'the repair frees the room first, and one refusal does not stop it',
  { skip: !python },
  async (t) => {
    const dossier = mkdtempSync(join(tmpdir(), 'flash-'));
    t.after(() => rmSync(dossier, { recursive: true }));
    for (const nom of [
      'a.py.steami-bak',
      'refus.py.steami-bak',
      'z.py.steami-bak',
      'b.py.steami-tmp',
    ])
      writeFileSync(join(dossier, nom), nom);
    const plein = `import os
vrai = os.rename
def rename(a, b):
    if 'refus' in a or any(n.endswith('-tmp') for n in os.listdir('${dossier}')):
        raise OSError(13)
    vrai(a, b)
os.rename = rename
`;
    await reparer({
      async executer(code) {
        const r = spawnSync('python3', ['-I', '-c', plein + code.replaceAll('/flash', dossier)]);
        return { erreur: r.status === 0 ? null : String(r.stderr), arrete: false };
      },
    });
    assert.deepEqual(readdirSync(dossier).sort(), ['a.py', 'refus.py.steami-bak', 'z.py']);
  },
);

test('a repair that fails is not fatal; stopped, it is not taken for done', async () => {
  const avec = (resultat) => reparer({ executer: async () => resultat });
  await avec({ erreur: 'Traceback\r\nOSError: 5\r\n', arrete: false });
  await assert.rejects(avec({ erreur: null, arrete: true }), { name: 'ArretDemande' });
});

test('a board silent during the repair does not block for ever', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let arretee = false;
  const attente = reparer({
    executer: () => new Promise(() => {}),
    arreter: async () => (arretee = true),
  });
  t.mock.timers.tick(10_000);
  await assert.rejects(attente, ErreurDelai);
  assert.equal(arretee, true);
});
