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
import { strToU8, unzipSync, zipSync } from 'fflate';
import { ErreurDelai } from '@steamicc/board-connection/repl';
import {
  lireArchiveCarte,
  lireFichiersCarte,
  lisible,
  lisibleChemin,
  PROFONDEUR_MAX,
  reparer,
  restaurerFichiersCarte,
  zipFichiersCarte,
} from './sauvegarde.mjs';
import { TEXTES } from '../textes/fr.mjs';

// A fake REPL over a fake recursive /flash: { 'path/from/flash': string | Uint8Array | { dossier: true } }.
function fauxRepl(arbo) {
  const lus = [];
  const ecrits = [];
  const fichiers = new Map();
  const dossiers = new Set();
  for (const [chemin, v] of Object.entries(arbo)) {
    if (v?.dossier) {
      dossiers.add(chemin);
    } else {
      fichiers.set(chemin, typeof v === 'string' ? strToU8(v) : v);
      const parties = chemin.split('/').slice(0, -1);
      parties.forEach((_, i) => dossiers.add(parties.slice(0, i + 1).join('/')));
    }
  }
  return {
    lus,
    ecrits,
    fichiers,
    dossiers,
    executer: async () => ({ erreur: null, arrete: false }),
    async listerFichiers(dossier = '/flash') {
      const prefixe = dossier === '/flash' ? '' : `${dossier.slice('/flash/'.length)}/`;
      const ici = (n) => n.startsWith(prefixe) && !n.slice(prefixe.length).includes('/');
      return [
        ...[...dossiers].filter(ici).map((n) => ({
          nom: n.slice(prefixe.length),
          taille: 0,
          dossier: true,
        })),
        ...[...fichiers.entries()]
          .filter(([n]) => ici(n))
          .map(([n, o]) => ({
            nom: n.slice(prefixe.length),
            taille: o.length,
            dossier: false,
          })),
      ];
    },
    async lireFichier(chemin) {
      lus.push(chemin);
      return fichiers.get(chemin.slice('/flash/'.length));
    },
    async ecrireFichier(chemin, contenu, options) {
      const relatif = chemin.slice('/flash/'.length);
      ecrits.push({ chemin, options });
      const parties = relatif.split('/').slice(0, -1);
      if (parties.length && !options?.creerDossiers) throw new Error('ENOENT');
      parties.forEach((_, i) => dossiers.add(parties.slice(0, i + 1).join('/')));
      fichiers.set(relatif, typeof contenu === 'string' ? strToU8(contenu) : contenu);
    },
  };
}

test('names and paths the REPL refuses are not readable', () => {
  assert.equal(lisible('main.py'), true);
  assert.equal(lisible('jacdac.mpy'), true);
  assert.equal(lisible('mes notes.txt'), false);
  assert.equal(lisible('donnée.csv'), false);
  assert.equal(lisible('main.py.steami-bak'), false);
  assert.equal(lisible('MAIN.PY.STEAMI-TMP'), false);
  assert.equal(lisibleChemin('lib/wsen_pads/device.mpy'), true);
  assert.equal(lisibleChemin('../evil.py'), false);
  assert.equal(lisibleChemin('lib/mes notes.txt'), false);
  assert.equal(lisibleChemin('a/'.repeat(PROFONDEUR_MAX) + 'x.py'), false);
});

test('files are read recursively including lib/ and subfolders, odd names are named', async () => {
  const repl = fauxRepl({
    'main.py': 'print("°")',
    'pins.py': 'P0 = 0',
    'lib/mod.py': 'X = 1',
    'lib/wsen_pads/device.mpy': Uint8Array.of(0x4d, 0x06),
    'lib/mon fichier.py': 'x',
    'donnees/mesures.csv': '1;2',
    'mes notes.txt': 'x',
    'main.py.steami-bak': 'ancien',
    'lib/mod.py.steami-tmp': 'reste',
    'dossier vide': { dossier: true },
  });
  const { fichiers, ignores } = await lireFichiersCarte(repl);
  assert.deepEqual(fichiers.map((f) => f.nom).sort(), [
    'donnees/mesures.csv',
    'lib/mod.py',
    'lib/wsen_pads/device.mpy',
    'main.py',
    'pins.py',
  ]);
  // Working files are never named; unreadable files and folders keep their relative path.
  assert.deepEqual(ignores.sort(), ['dossier vide', 'lib/mon fichier.py', 'mes notes.txt']);
});

test('lireArchiveCarte and restaurerFichiersCarte make a verified round trip', async () => {
  const source = fauxRepl({
    'main.py': 'print("°")',
    'lib/wsen_pads/device.mpy': Uint8Array.of(0x4d, 0x06, 0xff),
    'donnees/mesures.csv': '1;2\n',
  });
  const { fichiers } = await lireFichiersCarte(source);
  const archive = zipFichiersCarte(fichiers);
  const lue = lireArchiveCarte(archive);
  assert.deepEqual(lue.fichiers.map((f) => f.nom).sort(), [
    'donnees/mesures.csv',
    'lib/wsen_pads/device.mpy',
    'main.py',
  ]);
  assert.deepEqual(lue.ignores, []);

  // Restore onto a freshly erased board and verify every file & phase.
  const cible = fauxRepl({});
  const phases = [];
  const bilan = await restaurerFichiersCarte(cible, lue.fichiers, {
    surEtape: ({ phase }) => phases.push(phase),
  });
  assert.deepEqual(bilan.manquants, []);
  assert.deepEqual(bilan.restaures.sort(), [
    'donnees/mesures.csv',
    'lib/wsen_pads/device.mpy',
    'main.py',
  ]);
  assert.equal(phases.at(-1), 'verifier');
  assert.ok(cible.ecrits.every((e) => e.options?.creerDossiers === true));
  assert.deepEqual(cible.fichiers.get('lib/wsen_pads/device.mpy'), Uint8Array.of(0x4d, 0x06, 0xff));
});

test('restaurerFichiersCarte detects a single flipped byte of the same length', async () => {
  const cible = fauxRepl({});
  const originalEcrire = cible.ecrireFichier;
  cible.ecrireFichier = async (chemin, contenu, options) => {
    // Keep exact same byte length, flip one byte in main.py.
    const altere = chemin.endsWith('main.py') ? strToU8('print(2)') : contenu;
    return originalEcrire(chemin, altere, options);
  };
  const bilan = await restaurerFichiersCarte(cible, [
    { nom: 'main.py', octets: strToU8('print(1)') },
    { nom: 'lib/a.py', octets: strToU8('x = 1') },
  ]);
  assert.deepEqual(bilan.restaures, ['lib/a.py']);
  assert.deepEqual(bilan.manquants, ['main.py']);
});

test('a board with 201 small files caps backup at restore limits, flags horsLimites and round-trips', async () => {
  const arbo = {};
  for (let i = 0; i < 201; i += 1) arbo[`f${String(i).padStart(3, '0')}.py`] = 'x';
  const repl = fauxRepl(arbo);
  const { fichiers, ignores, horsLimites } = await lireFichiersCarte(repl);
  assert.equal(fichiers.length, 200);
  assert.equal(horsLimites, true);
  assert.equal(ignores.length, 1);
  // The produced ZIP is guaranteed to be accepted by lireArchiveCarte.
  const relu = lireArchiveCarte(zipFichiersCarte(fichiers));
  assert.equal(relu.fichiers.length, 200);
});

test('lireArchiveCarte ignores invalid entries and refuses empty or corrupt zips', () => {
  const mixte = zipSync({
    'lib/ok.mpy': Uint8Array.of(1, 2),
    '__MACOSX/._ok.mpy': strToU8('x'),
    '../evil.py': strToU8('x'),
    'mes notes.txt': strToU8('x'),
  });
  const lu = lireArchiveCarte(mixte);
  assert.deepEqual(
    lu.fichiers.map((f) => f.nom),
    ['lib/ok.mpy'],
  );
  assert.deepEqual(lu.ignores.sort(), ['../evil.py', 'mes notes.txt']);
  assert.throws(() => lireArchiveCarte(strToU8('pas un zip')), {
    message: TEXTES.fichierIllisible,
  });
  assert.throws(() => lireArchiveCarte(zipSync({ 'mes notes.txt': strToU8('x') })), {
    message: TEXTES.carteRestaurationVide,
  });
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
