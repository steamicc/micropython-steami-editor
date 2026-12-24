import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  LISEZ_MOI,
  licencesDuMoteur,
  licencesNpm,
  lireArchive,
  paquetsDe,
  zipDe,
} from './archive-demo.mjs';

const FICHIERS = {
  'demo/index.html': '<!doctype html>',
  'demo/assets/b.js': 'b',
  'demo/assets/B.js': 'B',
  'outils/lecture.mjs': 'export {}',
  LICENSE: 'GPL',
};
const sha256 = (texte) => createHash('sha256').update(texte).digest('hex');

test('SHA256SUMS: every other file, the paths sorted, as sha256sum reads it', () => {
  const contenu = unzipSync(zipDe(FICHIERS));
  assert.deepEqual(Object.keys(contenu), [
    ...['LICENSE', 'SHA256SUMS', 'demo/assets/B.js', 'demo/assets/b.js', 'demo/index.html'],
    'outils/lecture.mjs',
  ]);
  assert.equal(
    strFromU8(contenu.SHA256SUMS),
    ['LICENSE', 'demo/assets/B.js', 'demo/assets/b.js', 'demo/index.html', 'outils/lecture.mjs']
      .map((nom) => `${sha256(FICHIERS[nom])}  ${nom}\n`)
      .join(''),
  );
});

test('the same files give the same bytes, whatever their order, the hour and the time zone', (t) => {
  const zip = zipDe(FICHIERS);
  const { TZ } = process.env;
  t.after(() => {
    if (TZ === undefined) delete process.env.TZ;
    else process.env.TZ = TZ;
  });
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2031, 5, 3) });
  process.env.TZ = 'Pacific/Auckland';
  assert.deepEqual(zipDe(Object.fromEntries(Object.entries(FICHIERS).reverse())), zip);
});

test('a path that could go out of the folder, or that sha256sum would not read, is refused', () => {
  for (const nom of ['../a', '/a', 'a/../b', 'a//b', './a', 'a b', 'a\nb', 'a\\b', 'a/', '']) {
    assert.throws(() => zipDe({ [nom]: 'x' }), /path/, JSON.stringify(nom));
  }
  assert.throws(() => zipDe({ SHA256SUMS: 'x' }), /SHA256SUMS/);
});

test('an archive is read back; one that was changed is refused', () => {
  const zip = zipDe(FICHIERS);
  const lus = lireArchive(zip);
  assert.equal(strFromU8(lus['demo/index.html']), FICHIERS['demo/index.html']);
  const contenu = unzipSync(zip);
  const refuse = (change) =>
    assert.throws(() => lireArchive(zipSync({ ...contenu, ...change })), /SHA256SUMS/);
  refuse({ LICENSE: strToU8('MIT') });
  refuse({ 'demo/plus.js': strToU8('') });
  delete contenu.LICENSE;
  refuse({});
  assert.throws(() => lireArchive(zipSync({ a: strToU8('a') })), /SHA256SUMS/);
});

test('the npm packages of a build, from its modules and its files', () => {
  assert.deepEqual(
    paquetsDe([
      '/x/node_modules/react/index.js',
      '/x/node_modules/react/cjs/react.production.js?commonjs-proxy',
      '\0/x/node_modules/scheduler/index.js',
      '../../../node_modules/@fontsource/inter/files/a.woff2',
      '/x/node_modules/a/node_modules/@b/c/index.js',
      '/x/apps/editor/demo/main.jsx',
      '/x/node_modules/.cache/essai/demo/main.jsx',
      '\0vite/preload-helper.js',
    ]),
    ['@b/c', '@fontsource/inter', 'react', 'scheduler'],
  );
});

test('the licence of each package goes along; without one, no archive', async (t) => {
  const modules = await mkdtemp(join(tmpdir(), 'licences-'));
  t.after(() => rm(modules, { recursive: true, force: true }));
  for (const [nom, fichier] of [
    ['a', 'LICENSE'],
    ['@b/c', 'license.md'],
    ['sans', 'index.js'],
  ]) {
    await mkdir(join(modules, nom), { recursive: true });
    await writeFile(join(modules, nom, fichier), `of ${nom}`);
  }
  const licences = await licencesNpm(['a', '@b/c'], modules);
  assert.deepEqual(
    Object.entries(licences).map(([nom, octets]) => [nom, octets.toString()]),
    [
      ['licences/npm/a.txt', 'of a'],
      ['licences/npm/@b/c.txt', 'of @b/c'],
    ],
  );
  await assert.rejects(licencesNpm(['sans'], modules), /sans/);
});

test('the engine: the licence of MicroPython and the notices of what it was built with', async () => {
  const licences = await licencesDuMoteur();
  assert.match(licences['licences/micropython.txt'].toString(), /Damien P\. George/);
  const tiers = licences['licences/micropython-tiers.txt'].toString();
  for (const droits of [
    ...['Russ Cox', 'Paul Sokolovsky', 'Joergen Ibsen', 'Simon Tatham', 'Brad Conte'],
    ...['micropython-lib contributors', 'Python Software Foundation', 'Lance Ellinghouse'],
    ...['Emscripten authors', 'Rich Felker', 'Sun Microsystems', 'Arm Limited', 'Doug Lea'],
    ...['Neither the name of Google, Inc.', 'llvm.org/LICENSE.txt'],
  ]) {
    assert.ok(tiers.includes(droits), droits);
  }
  for (const nom of Object.keys(licences)) assert.ok(LISEZ_MOI.includes(nom), nom);
});
