// Tests de steami-recuperer-demo.sh sans réseau : un faux curl copie une archive de test.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const SCRIPT = fileURLToPath(new URL('./steami-recuperer-demo.sh', import.meta.url));
const VERSION = '9.8.7';
const PAGE = 'static/demo/9-8-7/index.html';
const LECTURE = '.external/steami-demo/outils/lecture.mjs';
const CONTENU = {
  LICENSE: 'GPL\n',
  'demo/index.html': '<html></html>\n',
  'demo/assets/index-a.js': '1\n',
  'demo/simulateur/micropython.wasm': 'wasm\n',
  'licences/npm/@codemirror/view.txt': 'MIT\n',
  'outils/lecture.mjs': 'export const lireProgramme = () => ({});\n',
};
const FAUX_CURL = `#!/bin/bash
while [ $# -gt 0 ]; do
  case "$1" in -o) out="$2"; shift 2 ;; *) shift ;; esac
done
echo appel >> "$FAUX_CURL_JOURNAL"
cp "$FAUX_CURL_ARCHIVE" "$out"
`;

const sha = (octets) => createHash('sha256').update(octets).digest('hex');

// Une archive zip sans compression, datée de 1980 comme la vraie. entrees : [nom, contenu, mode].
function zip(entrees) {
  const locales = [];
  const centrales = [];
  let place = 0;
  for (const [nom, contenu, mode = 0o100644] of entrees) {
    const [n, c] = [Buffer.from(nom), Buffer.from(contenu)];
    const commun = Buffer.alloc(26);
    commun.writeUInt16LE(20, 0);
    commun.writeUInt16LE(0x21, 8);
    commun.writeUInt32LE(crc32(c), 10);
    commun.writeUInt32LE(c.length, 14);
    commun.writeUInt32LE(c.length, 18);
    commun.writeUInt16LE(n.length, 22);
    const locale = Buffer.concat([Buffer.from('PK\x03\x04'), commun, n, c]);
    const suite = Buffer.alloc(14);
    suite.writeUInt32LE((mode << 16) >>> 0, 6);
    suite.writeUInt32LE(place, 10);
    // 0x0314 : écrite sous Unix, pour que les droits, donc les liens, comptent.
    centrales.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x03'), commun, suite, n]));
    locales.push(locale);
    place += locale.length;
  }
  const centre = Buffer.concat(centrales);
  const fin = Buffer.alloc(18);
  fin.writeUInt16LE(entrees.length, 4);
  fin.writeUInt16LE(entrees.length, 6);
  fin.writeUInt32LE(centre.length, 8);
  fin.writeUInt32LE(place, 12);
  return Buffer.concat([...locales, centre, Buffer.from('PK\x05\x06'), fin]);
}

function archive(contenu = CONTENU, { sommes, extra = [] } = {}) {
  const lignes = Object.entries(contenu).map(([nom, texte]) => `${sha(texte)}  ${nom}\n`);
  return zip([...Object.entries(contenu), ['SHA256SUMS', sommes ?? lignes.join('')], ...extra]);
}

async function site(t) {
  const tmp = await mkdtemp(path.join(tmpdir(), 'demo-'));
  t.after(() => rm(tmp, { recursive: true }));
  const dans = (nom) => path.join(tmp, 'site', nom);
  await mkdir(dans('static'), { recursive: true });
  await mkdir(path.join(tmp, 'bin'));
  await writeFile(path.join(tmp, 'bin/curl'), FAUX_CURL, { mode: 0o755 });
  const [journal, distante] = [path.join(tmp, 'curl.log'), path.join(tmp, 'distante.zip')];
  const epingler = (version, sha256) =>
    writeFile(dans('demo.json'), JSON.stringify({ version, sha256 }));
  const outil = {
    ...{ dans, epingler, locale: path.join(tmp, 'steami-demo.zip') },
    async deposer(octets, { sha256 = sha(octets), version = VERSION } = {}) {
      await writeFile(distante, octets);
      await epingler(version, sha256);
    },
    lancer(extra = {}) {
      const env = { ...process.env };
      delete env.CI;
      delete env.DEMO_ARCHIVE;
      delete env.FORCER_DEMO;
      Object.assign(env, {
        PATH: `${path.join(tmp, 'bin')}${path.delimiter}${env.PATH}`,
        ...{ FAUX_CURL_JOURNAL: journal, FAUX_CURL_ARCHIVE: distante },
        ...extra,
      });
      return new Promise((resolve) => {
        execFile('bash', [SCRIPT], { cwd: dans('.'), env }, (erreur, out, err) =>
          resolve({ code: erreur?.code ?? 0, out, err }),
        );
      });
    },
    async installer(extra) {
      const { code, out, err } = await outil.lancer(extra);
      assert.equal(code, 0, err);
      return out;
    },
    async refuser(attendu, extra) {
      const { code, err } = await outil.lancer(extra);
      assert.equal(code, 1);
      assert.match(err, attendu);
    },
    lire: (nom) => readFile(dans(nom), 'utf8'),
    telechargements: async () =>
      existsSync(journal) ? (await readFile(journal, 'utf8')).trim().split('\n').length : 0,
    async rienDInstalle() {
      assert.ok(!existsSync(dans('static/demo')));
      assert.ok(!existsSync(dans('.external/steami-demo')));
      const restes = (await readdir(dans('.external'))).filter((nom) => nom.startsWith('.fetch-'));
      assert.deepEqual(restes, []);
    },
  };
  await outil.deposer(archive());
  return outil;
}

test('la page servie à son numéro de version, avec les licences ; l’outil à part', async (t) => {
  const s = await site(t);
  const debut = Date.now() - 5000;
  await s.installer();
  const fichiers = async (dossier) => {
    const tous = await readdir(s.dans(dossier), { recursive: true, withFileTypes: true });
    return tous
      .filter((f) => f.isFile())
      .map((f) => path.relative(s.dans(dossier), path.join(f.parentPath, f.name)))
      .sort();
  };
  assert.deepEqual(await fichiers('static/demo'), [
    '9-8-7/LICENSE',
    '9-8-7/assets/index-a.js',
    '9-8-7/index.html',
    '9-8-7/licences/npm/@codemirror/view.txt',
    '9-8-7/simulateur/micropython.wasm',
  ]);
  assert.deepEqual(await fichiers('.external/steami-demo'), [
    '.sha256',
    'SHA256SUMS',
    'outils/lecture.mjs',
  ]);
  // L'archive date tout de 1980 : Docusaurus garderait la page d'une archive précédente.
  assert.ok((await stat(s.dans(PAGE))).mtimeMs > debut);
});

test('rien n’est téléchargé si elle est déjà là, sauf avec FORCER_DEMO ou page effacée', async (t) => {
  const s = await site(t);
  await s.installer();
  assert.match(await s.installer(), /déjà présente/);
  assert.equal(await s.telechargements(), 1);
  await s.installer({ FORCER_DEMO: '1' });
  assert.equal(await s.telechargements(), 2);
  await rm(s.dans('static/demo'), { recursive: true });
  await s.installer();
  assert.ok(existsSync(s.dans(PAGE)));
});

test('une autre version remplace tout le dossier, même avec la même archive', async (t) => {
  const s = await site(t);
  await s.installer();
  await s.deposer(archive(), { version: '9.9.0' });
  await s.installer();
  assert.deepEqual(await readdir(s.dans('static/demo')), ['9-9-0']);
});

test('DEMO_ARCHIVE : une archive locale, reprise à chaque changement, puis l’épinglée', async (t) => {
  const s = await site(t);
  await writeFile(s.locale, archive({ ...CONTENU, 'demo/index.html': 'locale\n' }));
  assert.match(await s.installer({ DEMO_ARCHIVE: s.locale }), /DEMO_ARCHIVE/);
  assert.equal(await s.telechargements(), 0);
  assert.equal(await s.lire(PAGE), 'locale\n');
  await writeFile(s.locale, archive({ ...CONTENU, 'demo/index.html': 'refaite\n' }));
  await s.installer({ DEMO_ARCHIVE: s.locale });
  assert.equal(await s.lire(PAGE), 'refaite\n');
  await s.installer();
  assert.equal(await s.lire(PAGE), CONTENU['demo/index.html']);
  await s.refuser(/DEMO_ARCHIVE/, { DEMO_ARCHIVE: s.locale, CI: 'true' });
  await s.refuser(/absente\.zip/, { DEMO_ARCHIVE: `${s.locale}/absente.zip` });
});

test('épinglage absent, mal formé ou provisoire : refusé sans télécharger', async (t) => {
  const s = await site(t);
  for (const version of ['v9.8.7', '../9.8.7', '9.8']) {
    await s.epingler(version, 'a'.repeat(64));
    await s.refuser(/demo\.json/);
  }
  await s.epingler('0.0.0', '0'.repeat(64));
  await s.refuser(/provisoire/);
  await rm(s.dans('demo.json'));
  await s.refuser(/demo\.json/);
  assert.equal(await s.telechargements(), 0);
});

test('archive douteuse ou incomplète : refusée, sans rien installer', async (t) => {
  const s = await site(t);
  const sans = (absent) =>
    archive(Object.fromEntries(Object.entries(CONTENU).filter(([nom]) => nom !== absent)));
  const extra = (...entree) => archive(CONTENU, { extra: [entree] });
  for (const [octets, attendu, options] of [
    [archive(), /sha256/, { sha256: '1'.repeat(64) }],
    [extra('demo/../../evil.js', 'x'), /hors du dossier/],
    [extra('/tmp/evil.js', 'x'), /hors du dossier/],
    [extra('demo/lien.js', '/etc/passwd', 0o120777), /liens symboliques/],
    [archive(CONTENU, { sommes: `${'0'.repeat(64)}  demo/index.html\n` }), /SHA256SUMS/],
    [sans('demo/index.html'), /demo\/index\.html/],
    [sans('demo/simulateur/micropython.wasm'), /micropython\.wasm/],
    [sans('outils/lecture.mjs'), /lecture\.mjs/],
    [sans('LICENSE'), /LICENSE/],
  ]) {
    await s.deposer(octets, options);
    await s.refuser(attendu);
    await s.rienDInstalle();
  }
});

test('un refus laisse la carte simulée déjà installée', async (t) => {
  const s = await site(t);
  await s.installer();
  await s.deposer(archive(), { sha256: '1'.repeat(64) });
  await s.refuser(/sha256/);
  assert.ok(existsSync(s.dans(PAGE)) && existsSync(s.dans(LECTURE)));
});
