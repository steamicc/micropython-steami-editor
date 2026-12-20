// The scripts that repl.mjs and sauvegarde.mjs send to the board, run by a real
// MicroPython (replReel.mjs). The simulated /flash of the other suites
// (flash-simulee.mjs) must give the same results. The protocol and the messages are in repl.test.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { MORCEAU_FICHIER, TEXTE_FLASH_PLEINE } from '@steamicc/board-connection/repl';
import { ouvrirCarteReelle } from './replReel.mjs';
import { ouvrirCarteSimulee } from './replSimule.mjs';
import { reparer } from './sauvegarde.mjs';

const encodeur = new TextEncoder();
const octets = (n, pas = 7) => Uint8Array.from({ length: n }, (_, i) => (i * pas) % 256);
// /flash, with the bytes as text.
const textes = (carte) =>
  Object.fromEntries(
    Object.entries(carte.contenu()).map(([nom, o]) => [nom, o && new TextDecoder().decode(o)]),
  );

test('the version of the firmware, or null', async () => {
  const sans = await ouvrirCarteReelle();
  assert.equal(await sans.brancher().lireVersion(), null);
  const avec = await ouvrirCarteReelle({
    fichiers: { '/lib/steami/__init__.py': '', '/lib/steami/version.py': "VERSION = 'v0.75.0'\n" },
  });
  assert.equal(await avec.brancher().lireVersion(), 'v0.75.0');
});

test('a program imports the files of /ram before any other', async () => {
  const carte = await ouvrirCarteReelle({
    fichiers: { '/lib/mesures.py': "print('lib')\n" },
  });
  const repl = carte.brancher();
  const module = `print('ram')\n# ${'é'.repeat(MORCEAU_FICHIER)}\n`;
  await repl.ecrireFichierRam('mesures.py', module);
  let sortie = '';
  const surSortie = (texte) => (sortie += texte);
  const r = await repl.executer("import mesures\nprint(len(open('/ram/mesures.py').read()))", {
    surSortie,
  });
  assert.deepEqual(r, { erreur: null, arrete: false });
  assert.deepEqual(sortie.trim().split(/\r?\n/), ['ram', String(module.length)]);
});

test('the scripts that end well leave no name to the program of the student', async () => {
  const carte = await ouvrirCarteReelle({ fichiers: { 'a.py': 'a' } });
  const repl = carte.brancher();
  await repl.executer('pass'); // the engine names __file__ at its first command
  const avant = carte.noms();
  await repl.listerFichiers();
  await repl.lireFichier('/flash/a.py');
  await repl.ecrireFichier('/flash/a.py', 'b');
  await repl.ecrireFichier('/flash/lib/m.mpy', 'm');
  await repl.empreintesLib(['m.mpy']);
  await repl.supprimerFichier('/flash/a.py');
  await repl.lireVersion();
  await repl.ecrireFichierRam('b.py', 'b');
  await reparer(repl);
  assert.deepEqual(carte.noms(), avant);
});

test('nor do the scripts that fail, or that run out of room', async () => {
  const carte = await ouvrirCarteReelle();
  const repl = carte.brancher();
  await repl.executer('pass');
  const avant = carte.noms();
  await assert.rejects(repl.lireFichier('/flash/absent.py'));
  await assert.rejects(repl.supprimerFichier('/flash/absent.py'));
  await assert.rejects(repl.listerFichiers('/flash/absent'));
  carte.remplir();
  await assert.rejects(repl.ecrireFichier('/flash/a.py', 'a'));
  await assert.rejects(repl.ecrireFichierRam('a.py', 'a'));
  assert.deepEqual(carte.noms(), avant);
});

test('a program: what it prints, and its error with the line', async () => {
  const carte = await ouvrirCarteReelle();
  let sortie = '';
  const { erreur, arrete } = await carte.brancher().executer('print("21 °C")\nx = 1 / 0\n', {
    surSortie: (texte) => (sortie += texte),
  });
  assert.equal(sortie.trim(), '21 °C');
  assert.equal(arrete, false);
  assert.match(erreur, /line 2, in <module>\s+ZeroDivisionError: /);
});

// --- the same cases for the simulated /flash ---

for (const [moteur, ouvrir] of [
  ['micropython', ouvrirCarteReelle],
  ['simulated', ouvrirCarteSimulee],
]) {
  test(`${moteur}: the list gives the size in bytes, and the folders`, async () => {
    const carte = await ouvrir({
      fichiers: { 'main.py': 'print("é")', 'vide.txt': '', 'lib/m.mpy': 'abc' },
    });
    const repl = carte.brancher();
    assert.deepEqual(await repl.listerFichiers(), [
      { nom: 'lib', taille: 0, dossier: true },
      { nom: 'main.py', taille: 11, dossier: false },
      { nom: 'vide.txt', taille: 0, dossier: false },
    ]);
    assert.deepEqual(await repl.listerFichiers('/flash/lib'), [
      { nom: 'm.mpy', taille: 3, dossier: false },
    ]);
    await assert.rejects(repl.listerFichiers('/flash/absent'), /n'existe pas sur la carte/);
  });

  test(`${moteur}: what is written is read back, whatever the size and the bytes`, async () => {
    const carte = await ouvrir();
    const repl = carte.brancher();
    const M = MORCEAU_FICHIER;
    for (const n of [0, 1, 255, M - 1, M, M + 1, 2 * M + 5]) {
      await repl.ecrireFichier('/flash/a.bin', octets(n));
      assert.deepEqual(await repl.lireFichier('/flash/a.bin'), octets(n), `${n} bytes`);
      assert.deepEqual(Object.keys(carte.contenu()), ['a.bin']);
    }
    await repl.ecrireFichier('/flash/main.py', 'print("21,5 °C 🌡")\n');
    assert.equal(textes(carte)['main.py'], 'print("21,5 °C 🌡")\n');
    await assert.rejects(repl.lireFichier('/flash/absent.py'), /n'existe pas sur la carte/);
  });

  test(`${moteur}: a library: its folder is made once, and its hash is the one of its bytes`, async () => {
    const carte = await ouvrir();
    const repl = carte.brancher();
    const sha = (o) => createHash('sha256').update(o).digest('hex');
    assert.deepEqual(await repl.empreintesLib(['a.mpy']), { 'a.mpy': null });
    await repl.ecrireFichier('/flash/lib/a.mpy', octets(5000));
    await repl.ecrireFichier('/flash/lib/vide.mpy', octets(0));
    assert.deepEqual(await repl.empreintesLib(['a.mpy', 'vide.mpy', 'absent.mpy']), {
      'a.mpy': sha(octets(5000)),
      'vide.mpy': sha(octets(0)),
      'absent.mpy': null,
    });
    assert.deepEqual(Object.keys(carte.contenu()).sort(), ['lib', 'lib/a.mpy', 'lib/vide.mpy']);
  });

  test(`${moteur}: a file is deleted, and one that is not there is told`, async () => {
    const carte = await ouvrir({ fichiers: { 'a.py': 'a', 'b.py': 'b' } });
    const repl = carte.brancher();
    await repl.supprimerFichier('/flash/a.py');
    assert.deepEqual(textes(carte), { 'b.py': 'b' });
    await assert.rejects(repl.supprimerFichier('/flash/a.py'), /n'existe pas sur la carte/);
  });

  test(`${moteur}: the repair of a folder: the only copies come back, the rest of the work goes`, async () => {
    const carte = await ouvrir({
      fichiers: {
        'main.py': 'main',
        'main.py.steami-bak': 'out of date',
        'seul.py.STEAMI-BAK': 'seul',
        'neuf.py.steami-tmp': 'half',
        'dossier.steami-tmp/a.py': 'a',
        'photos.steami-bak/b.py': 'b',
        'notes/c.py': 'c',
        'notes.steami-bak': 'not the copy of a folder',
        'lib/m.mpy.steami-bak': 'not looked at',
      },
    });
    const remis = [];
    const repl = carte.brancher();
    repl.signalerRemis = (noms) => remis.push(...noms);
    await reparer(repl);
    assert.deepEqual(remis, ['seul.py']);
    assert.deepEqual(textes(carte), {
      'main.py': 'main',
      'seul.py': 'seul',
      'dossier.steami-tmp': null,
      'dossier.steami-tmp/a.py': 'a',
      'photos.steami-bak': null,
      'photos.steami-bak/b.py': 'b',
      notes: null,
      'notes/c.py': 'c',
      'notes.steami-bak': 'not the copy of a folder',
      lib: null,
      'lib/m.mpy.steami-bak': 'not looked at',
    });
  });

  // --- a write that does not end ---
  // After the preparation, each script changes one name of /flash at most: to cut between
  // them is to cut everywhere, but within the write of a piece, which only touches the
  // .steami-tmp.

  // Two pieces: prepare, write, write, set the old one aside, install, purge.
  const ETAPES = 6;
  const ANCIEN = 'ancien\n';
  const NOUVEAU = 'n'.repeat(MORCEAU_FICHIER + 10);

  async function ecrireCoupee(couperAvant, fichiers = { 'main.py': ANCIEN }) {
    const carte = await ouvrir({ fichiers });
    const ecriture = carte.brancher({ couperAvant }).ecrireFichier('/flash/main.py', NOUVEAU);
    if (couperAvant < ETAPES) await assert.rejects(ecriture, /unplugged/);
    else await ecriture;
    assert.equal(carte.commandes.length, Math.min(couperAvant, ETAPES));
    return carte;
  }

  for (let etape = 0; etape <= ETAPES; etape += 1) {
    test(`${moteur}: unplugged before the step ${etape} of a write: a whole version is put back`, async () => {
      const carte = await ecrireCoupee(etape);
      const remis = [];
      const repl = carte.brancher();
      repl.signalerRemis = (noms) => remis.push(...noms);
      await reparer(repl);
      assert.deepEqual(textes(carte), { 'main.py': etape < 5 ? ANCIEN : NOUVEAU });
      // Told only when the file was missing.
      assert.deepEqual(remis, etape === 4 ? ['main.py'] : []);
    });

    test(`${moteur}: unplugged before the step ${etape} of a write: the next write ends well`, async () => {
      const carte = await ecrireCoupee(etape);
      // Its own first step already puts a whole version back.
      await assert.rejects(
        carte.brancher({ couperAvant: 1 }).ecrireFichier('/flash/main.py', 'x'),
        /unplugged/,
      );
      assert.deepEqual(textes(carte), { 'main.py': etape < 5 ? ANCIEN : NOUVEAU });
      await carte.brancher().ecrireFichier('/flash/main.py', 'encore');
      assert.deepEqual(textes(carte), { 'main.py': 'encore' });
    });

    test(`${moteur}: unplugged before the step ${etape} of the first write of a file: whole, or none`, async () => {
      const carte = await ecrireCoupee(etape, {});
      await reparer(carte.brancher());
      assert.deepEqual(textes(carte), etape < 5 ? {} : { 'main.py': NOUVEAU });
    });
  }

  for (const [chemin, erreur] of [
    ['/flash/main.py', 28],
    ['/flash/lib/m.mpy', 28],
    ['/flash/lib/m.mpy', 13],
  ]) {
    test(`${moteur}: no room for ${chemin} (OSError ${erreur}): told, and the old one stays alone`, async () => {
      const carte = await ouvrir({
        fichiers: { [chemin.slice('/flash/'.length)]: ANCIEN },
      });
      const repl = carte.brancher();
      const avant = textes(carte);
      carte.remplir(erreur);
      await assert.rejects(repl.ecrireFichier(chemin, NOUVEAU), {
        message: TEXTE_FLASH_PLEINE,
        raison: 'flash-pleine',
      });
      assert.deepEqual(textes(carte), avant);
      carte.remplir(0);
      await repl.ecrireFichier(chemin, NOUVEAU);
      assert.deepEqual(encodeur.encode(NOUVEAU), await repl.lireFichier(chemin));
    });
  }

  test(`${moteur}: a folder has the name of the file: told, and nothing changes`, async () => {
    const carte = await ouvrir({
      fichiers: { 'notes/a.txt': 'a', 'notes.steami-bak': 'the only copy of something' },
    });
    const avant = textes(carte);
    await assert.rejects(carte.brancher().ecrireFichier('/flash/notes', 'x'), {
      message: "Impossible d'écrire /flash/notes : un dossier porte ce nom sur la carte.",
    });
    assert.deepEqual(textes(carte), avant);
  });
}
