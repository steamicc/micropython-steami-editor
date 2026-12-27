// Tests du plugin remark des blocs MicroPython exécutables.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { compile } from '@mdx-js/mdx';

const require = createRequire(import.meta.url);
const remarkCodeFile = require('./code-file.cjs');
const remarkMicropythonRun = require('./micropython-run.cjs');
const { encoderProjet } = require('../greffon/projet-editeur.cjs');
const { modulesImportes, modulesNonGeles } = remarkMicropythonRun;

const LIB = '.external/micropython-steami-lib/lib';

// Petite copie de la bibliothèque : hts221 et gc9a01 non gelés (gc9a01 n'a que
// son .not-frozen, comme au tag v0.29.0), ism330dl et wsen-pads gelés.
function creerRacine() {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'remark-mpy-'));
  const ecrire = (relatif, contenu) => {
    const absolu = path.join(racine, relatif);
    fs.mkdirSync(path.dirname(absolu), { recursive: true });
    fs.writeFileSync(absolu, contenu);
  };
  ecrire(`${LIB}/hts221/.not-frozen`, 'Not frozen.\n');
  ecrire(`${LIB}/hts221/manifest.py`, 'package("hts221")\n');
  ecrire(`${LIB}/hts221/hts221/__init__.py`, '');
  ecrire(`${LIB}/hts221/examples/humidity.py`, 'from hts221 import HTS221\nprint(1)\n');
  ecrire(`${LIB}/gc9a01/.not-frozen`, 'Not frozen.\n');
  ecrire(`${LIB}/ism330dl/ism330dl/__init__.py`, '');
  ecrire(
    `${LIB}/ism330dl/examples/basic_read.py`,
    '"""Lit l\'accéléromètre.\nfrom hts221 import HTS221\n"""\n' +
      '# import hts221\nfrom machine import I2C\nfrom ism330dl import ISM330DL\nprint("hts221")\n',
  );
  ecrire(`${LIB}/wsen-pads/wsen_pads/__init__.py`, '');
  ecrire(
    `${LIB}/wsen-pads/examples/station_env.py`,
    'from wsen_pads import (\n    WSEN_PADS,\n)\nfrom hts221 import (\n    HTS221,\n)\n',
  );
  ecrire(`${LIB}/wsen-pads/examples/ecran_rond.py`, 'import gc9a01.device as d\n');
  ecrire('.external/samples/pins.py', 'LED = 1\n');
  ecrire('.external/samples/mesh.py', 'MESH = "é"\n');
  return racine;
}

function page(racine, ...blocs) {
  return {
    tree: { type: 'root', children: blocs.map((b) => ({ type: 'code', ...b })) },
    file: { cwd: racine, path: path.join(racine, 'docs/software/essai.md') },
  };
}

function transformer({ tree, file }, options) {
  remarkCodeFile()(tree, file);
  remarkMicropythonRun(options)(tree, file);
  return tree.children;
}

function attributs(noeud) {
  return Object.fromEntries(noeud.attributes.map((a) => [a.name, a.value]));
}

test('bloc run → composant ajouté juste après le bloc, qui reste affiché', () => {
  const racine = creerRacine();
  const enfants = transformer(page(racine, { lang: 'python', meta: 'run', value: 'print(1)' }));
  assert.equal(enfants.length, 2);
  assert.equal(enfants[0].type, 'code');
  assert.equal(enfants[0].value, 'print(1)');
  assert.equal(enfants[1].type, 'mdxJsxFlowElement');
  assert.equal(enfants[1].name, 'EssayerMicroPython');
  assert.ok(enfants[1].attributes.every((a) => a.type === 'mdxJsxAttribute'));
  const { projet, ...reste } = attributs(enfants[1]);
  assert.deepEqual(reste, { id: 'software/essai.md#1', code: 'print(1)' });
  assert.match(projet, /^[A-Za-z0-9_-]+$/);
});

test('les marques du plugin sont retirées du meta, le reste est gardé', () => {
  const racine = creerRacine();
  const enfants = transformer(
    page(racine, { lang: 'python', meta: 'title="run.py" run {1}', value: 'print(1)' }),
  );
  assert.equal(enfants[0].meta, 'title="run.py" {1}');
  assert.equal(enfants.length, 2);
});

test('bloc sans marque → rien', () => {
  const racine = creerRacine();
  const enfants = transformer(
    page(
      racine,
      { lang: 'python', meta: null, value: 'print(1)' },
      { lang: 'python', meta: 'title="run"', value: 'print(1)' },
      { lang: 'bash', meta: 'run', value: 'ls' },
    ),
  );
  assert.equal(enfants.length, 3);
  assert.ok(enfants.every((n) => n.type === 'code'));
});

test('exemple de la lib gelé → bouton, imports cités dans un commentaire ou une chaîne ignorés', () => {
  const racine = creerRacine();
  const enfants = transformer(
    page(racine, {
      lang: 'python',
      meta: `file=${LIB}/ism330dl/examples/basic_read.py`,
      value: '',
    }),
  );
  assert.equal(enfants.length, 2);
  assert.match(attributs(enfants[1]).code, /from ism330dl import ISM330DL/);
});

test('pilote V1a/V1b marqué .not-frozen → bouton gardé (le bouton l’installe)', () => {
  const racine = creerRacine();
  fs.writeFileSync(path.join(racine, LIB, 'wsen-pads/.not-frozen'), 'Not frozen.\n');
  fs.writeFileSync(
    path.join(racine, LIB, 'wsen-pads/examples/pression.py'),
    'from wsen_pads import WSEN_PADS\n',
  );
  const enfants = transformer(
    page(racine, { lang: 'python', meta: `file=${LIB}/wsen-pads/examples/pression.py`, value: '' }),
  );
  assert.equal(enfants.length, 2);
  assert.ok(!modulesNonGeles(racine).has('wsen_pads'));
});

test('exemple de la lib qui importe hts221 → rien (import simple ou entre parenthèses)', () => {
  const racine = creerRacine();
  const enfants = transformer(
    page(
      racine,
      { lang: 'python', meta: `file=${LIB}/hts221/examples/humidity.py`, value: '' },
      { lang: 'python', meta: `file=${LIB}/wsen-pads/examples/station_env.py`, value: '' },
      { lang: 'python', meta: `file=${LIB}/wsen-pads/examples/ecran_rond.py`, value: '' },
    ),
  );
  assert.equal(enfants.length, 3);
  assert.ok(enfants.every((n) => n.type === 'code'));
});

test('norun l’emporte sur run et sur un exemple gelé', () => {
  const racine = creerRacine();
  const enfants = transformer(
    page(
      racine,
      { lang: 'python', meta: 'run norun', value: 'print(1)' },
      { lang: 'python', meta: `norun file=${LIB}/ism330dl/examples/basic_read.py`, value: '' },
    ),
  );
  assert.equal(enfants.length, 2);
  assert.ok(enfants.every((n) => n.type === 'code'));
});

test('confirm et files transmis ; id = page#rang du bloc', () => {
  const racine = creerRacine();
  const enfants = transformer(
    page(
      racine,
      { lang: 'bash', meta: null, value: 'ls' },
      {
        lang: 'python',
        meta: 'run confirm="Efface la flash externe, données comprises" files=.external/samples/pins.py,.external/samples/mesh.py',
        value: 'import pins',
      },
    ),
  );
  assert.equal(enfants.length, 3);
  const a = attributs(enfants[2]);
  assert.equal(a.id, 'software/essai.md#2');
  assert.equal(a.confirmation, 'Efface la flash externe, données comprises');
  assert.deepEqual(JSON.parse(a.fichiers), [
    { nom: 'pins.py', contenu: 'LED = 1\n' },
    { nom: 'mesh.py', contenu: 'MESH = "é"\n' },
  ]);
  assert.equal(enfants[1].meta, undefined);
});

test('files : chemin hors de .external, absolu, remontant ou absent → erreur', () => {
  const racine = creerRacine();
  for (const files of [
    'docs/x.py',
    '/etc/passwd',
    '.external/../secret.py',
    '.external/absent.py',
  ]) {
    assert.throws(
      () => transformer(page(racine, { lang: 'python', meta: `run files=${files}`, value: 'x' })),
      /remark-micropython-run/,
      files,
    );
  }
});

test('files : deux fichiers de même nom → erreur', () => {
  const racine = creerRacine();
  fs.mkdirSync(path.join(racine, '.external/autre'), { recursive: true });
  fs.writeFileSync(path.join(racine, '.external/autre/pins.py'), '');
  assert.throws(
    () =>
      transformer(
        page(racine, {
          lang: 'python',
          meta: 'run files=.external/samples/pins.py,.external/autre/pins.py',
          value: 'x',
        }),
      ),
    /pins\.py/,
  );
});

test('modulesImportes : formes d’import reconnues', () => {
  const code = [
    'import a',
    'import b.c as d, e',
    'from f import g',
    'from h.i import (',
    '    j,',
    '    k,',
    ')',
    'from . import relatif',
    'from \\',
    '    l import m',
    'x = 1; import n',
    'try:',
    '    import o',
    'except ImportError:',
    '    pass',
    's = "import p"  # import q',
    "t = '''",
    'from r import s',
    "'''",
  ].join('\n');
  assert.deepEqual([...modulesImportes(code)].sort(), ['a', 'b', 'e', 'f', 'h', 'l', 'n', 'o']);
});

test('modulesNonGeles : noms importables lus dans le dossier, nom du dossier sinon', () => {
  const racine = creerRacine();
  assert.deepEqual([...modulesNonGeles(racine)].sort(), ['gc9a01', 'hts221']);
});

test('compilé par MDX : le bloc coloré puis <EssayerMicroPython>', async () => {
  const racine = creerRacine();
  const source = '# Essai\n\n```python run confirm="Remplace l’heure"\nprint("é")\n```\n';
  const sortie = String(
    await compile(
      { value: source, cwd: racine, path: path.join(racine, 'docs/essai.md') },
      { remarkPlugins: [remarkCodeFile, remarkMicropythonRun] },
    ),
  );
  const bloc = sortie.indexOf('_components.pre');
  const bouton = sortie.indexOf('_jsx(EssayerMicroPython');
  assert.ok(bloc >= 0, sortie);
  assert.ok(bouton > bloc, sortie);
  assert.match(sortie, /id: "essai\.md#1"/);
  assert.match(sortie, /code: "print\(\\"é\\"\)"/);
  assert.match(sortie, /confirmation: "Remplace l’heure"/);
});

// --- Programmes de micropython-steami-sample ---------------------------------

const SAMPLE = '.external/micropython-steami-sample/examples';
const MAIN = `"""Fait clignoter la LED.\n\nDescription.\n"""\n\nimport led\nled.on()\n`;

function racineSample() {
  const racine = creerRacine();
  const ecrire = (relatif, contenu) => {
    const absolu = path.join(racine, relatif);
    fs.mkdirSync(path.dirname(absolu), { recursive: true });
    fs.writeFileSync(absolu, contenu);
  };
  ecrire(`${SAMPLE}/activites/seul/main.py`, MAIN);
  ecrire(`${SAMPLE}/activites/avec-annexes/main.py`, MAIN);
  ecrire(`${SAMPLE}/activites/avec-annexes/zeta.py`, 'Z = 1\n');
  ecrire(`${SAMPLE}/activites/avec-annexes/alpha.py`, 'A = "é"\n');
  ecrire(`${SAMPLE}/activites/avec-annexes/README.md`, '# pas du Python\n');
  // Variante pour les blocs de Vittascience : jamais jointe.
  ecrire(`${SAMPLE}/activites/avec-annexes/main-vittascience.py`, 'V = 1\n');
  ecrire(`${SAMPLE}/activites/gros/main.py`, 'x = 1\n');
  // 4 annexes de 6 144 octets (12 blocs) + main.py (1 bloc) : 25 088 octets > seuil.
  for (const n of [1, 2, 3, 4])
    ecrire(`${SAMPLE}/activites/gros/m${n}.py`, `# ${'a'.repeat(6000)}\n`);
  return racine;
}

function pageSample(racine, id, meta) {
  const bloc = {
    lang: 'python',
    meta: `file=${SAMPLE}/${id}/main.py${meta ? ` ${meta}` : ''}`,
    value: '',
  };
  return page(racine, bloc);
}

test('sample : bouton sans run, docstring retirée, pas de fichiers sans annexe', () => {
  const racine = racineSample();
  const enfants = transformer(pageSample(racine, 'activites/seul'));
  assert.equal(enfants.length, 2);
  assert.equal(enfants[0].value, 'import led\nled.on()');
  const a = attributs(enfants[1]);
  assert.equal(a.code, 'import led\nled.on()');
  assert.equal(a.fichiers, undefined);
  assert.equal(enfants[0].meta, undefined);
});

test('sample : l’identifiant de l’exemple est posé en attribut exemple=', () => {
  const racine = racineSample();
  const enfants = transformer(pageSample(racine, 'activites/avec-annexes'));
  assert.equal(attributs(enfants[1]).exemple, 'activites/avec-annexes');
});

// Projet lu comme le fait l'éditeur (deflate-raw, JSON v1).
function lireProjet(projet) {
  return JSON.parse(zlib.inflateRawSync(Buffer.from(projet, 'base64url')).toString('utf8'));
}

test('sample : pas de projet=, l’éditeur connaît déjà l’exemple', () => {
  const enfants = transformer(pageSample(racineSample(), 'activites/seul'));
  assert.equal(attributs(enfants[1]).projet, undefined);
});

test('bloc run : projet= contient le programme, nommé d’après la section', () => {
  const { tree, file } = page(racineSample(), {
    lang: 'python',
    meta: 'run',
    value: 'print("é")',
  });
  const titre = (...children) => ({ type: 'heading', depth: 2, children });
  tree.children.unshift(
    titre({ type: 'text', value: 'Avant' }),
    titre(
      { type: 'text', value: 'Lire ' },
      { type: 'inlineCode', value: 'temp' },
      { type: 'text', value: ' {#lire}' },
    ),
  );
  const a = attributs(transformer({ tree, file }).at(-1));
  assert.equal(a.exemple, undefined);
  assert.deepEqual(lireProjet(a.projet), {
    v: 1,
    nom: 'Lire temp',
    fichiers: [['main.py', 'print("é")']],
  });
});

test('bloc de la bibliothèque : projet= aussi, au nom de la page sans section', () => {
  const racine = racineSample();
  const lib = '.external/micropython-steami-lib/lib/led/examples/blink.py';
  fs.mkdirSync(path.join(racine, path.dirname(lib)), { recursive: true });
  fs.writeFileSync(path.join(racine, lib), 'import led\n');
  const enfants = transformer(page(racine, { lang: 'python', meta: `file=${lib}`, value: '' }));
  assert.equal(enfants.length, 2);
  const a = attributs(enfants[1]);
  assert.equal(a.exemple, undefined);
  const projet = lireProjet(a.projet);
  assert.ok(projet.nom.length > 0);
  assert.equal(projet.fichiers[0][0], 'main.py');
});

test('encoderProjet : annexes jointes, nom borné, null au-delà de la limite de l’éditeur', () => {
  const annexe = { nom: 'pins.py', contenu: 'P = 1' };
  const projet = lireProjet(encoderProjet('n'.repeat(150), 'x = 1', [annexe]));
  assert.equal(projet.nom.length, 100);
  assert.deepEqual(projet.fichiers, [
    ['main.py', 'x = 1'],
    ['pins.py', 'P = 1'],
  ]);
  // Texte peu compressible.
  const long = Array.from({ length: 9000 }, (_, i) => Math.sin(i).toString(36).slice(3)).join('');
  assert.equal(encoderProjet('Long', long), null);
});

test('sample : identifiant mal formé → erreur claire du build', () => {
  const racine = racineSample();
  for (const id of ['Activites/Seul', 'activites/mon_exemple', 'activites/-x', 'activites/Seul2']) {
    const absolu = path.join(racine, SAMPLE, id, 'main.py');
    fs.mkdirSync(path.dirname(absolu), { recursive: true });
    fs.writeFileSync(absolu, 'x = 1\n');
    assert.throws(
      () => transformer(pageSample(racine, id)),
      (e) => e.message.includes(id) && /minuscules/.test(e.message) && /exemple/.test(e.message),
      id,
    );
  }
});

test('sample : annexes automatiques, .py triés par nom, main.py, main-vittascience.py et autres fichiers exclus, annexes entières', () => {
  const racine = racineSample();
  const enfants = transformer(pageSample(racine, 'activites/avec-annexes'));
  assert.deepEqual(JSON.parse(attributs(enfants[1]).fichiers), [
    { nom: 'alpha.py', contenu: 'A = "é"\n' },
    { nom: 'zeta.py', contenu: 'Z = 1\n' },
  ]);
});

test('replie : le nombre de lignes du programme, et la marque retirée', () => {
  const racine = racineSample();
  const enfants = transformer(pageSample(racine, 'activites/seul', 'replie'));
  assert.equal(attributs(enfants[1]).replie, String(enfants[0].value.trimEnd().split('\n').length));
  assert.equal(enfants[0].meta, undefined);
  assert.throws(
    () => transformer(pageSample(racine, 'activites/seul', 'replie norun')),
    /replie.*norun/,
  );
});

test('sample : confirm= garde son fonctionnement', () => {
  const racine = racineSample();
  const enfants = transformer(pageSample(racine, 'activites/seul', 'confirm="Efface tout"'));
  assert.equal(attributs(enfants[1]).confirmation, 'Efface tout');
});

test('sample : norun → pas de bouton, docstring tout de même retirée', () => {
  const racine = racineSample();
  const enfants = transformer(pageSample(racine, 'activites/seul', 'norun'));
  assert.equal(enfants.length, 1);
  assert.equal(enfants[0].value, 'import led\nled.on()');
});

test('sample : files= explicite → erreur, même avec norun', () => {
  const racine = racineSample();
  for (const meta of ['files=.external/samples/pins.py', 'norun files=.external/samples/pins.py']) {
    assert.throws(
      () => transformer(pageSample(racine, 'activites/seul', meta)),
      /files= est interdit/,
    );
  }
});

test('sample : au-delà du seuil sur /ram → erreur claire ; norun passe', () => {
  const racine = racineSample();
  assert.throws(
    () => transformer(pageSample(racine, 'activites/gros')),
    (e) =>
      e.message.includes('activites/gros/main.py') &&
      e.message.includes('25088') &&
      e.message.includes('norun'),
  );
  assert.equal(transformer(pageSample(racine, 'activites/gros', 'norun')).length, 1);
});

test('sample : dossier absent → erreur invitant au prebuild', () => {
  const racine = racineSample();
  assert.throws(
    () => transformer(pageSample(racine, 'activites/absent')),
    /introuvable|not found/i,
  );
});

// --- Bibliothèques des programmes du sample ------------------------------------

const DECLARATION = '{ "deps": [["github:steamicc/micropython-steami-lib/lib/jacdac", "latest"]] }';

// Programme activites/bus : { "<fichier>": "<contenu>" } à côté de la bibliothèque jacdac.
function racineBus(fichiers) {
  const racine = creerRacine();
  const contenus = {
    [`${LIB}/jacdac/.not-frozen`]: '',
    [`${LIB}/jacdac/jacdac.py`]: '',
    [`${LIB}/jacdac/jacdac_slider.py`]: '',
    ...Object.fromEntries(
      Object.entries(fichiers).map(([nom, contenu]) => [`${SAMPLE}/activites/bus/${nom}`, contenu]),
    ),
  };
  for (const [relatif, contenu] of Object.entries(contenus)) {
    const absolu = path.join(racine, relatif);
    fs.mkdirSync(path.dirname(absolu), { recursive: true });
    fs.writeFileSync(absolu, contenu);
  }
  return racine;
}
const bus = (fichiers, meta) => transformer(pageSample(racineBus(fichiers), 'activites/bus', meta));

test('sample : la bibliothèque déclarée et importée est posée en attribut dependances=', () => {
  for (const fichiers of [
    { 'main.py': 'from jacdac import Slider\n' },
    { 'main.py': 'import jacdac_slider\n' },
    { 'main.py': 'import aide\n', 'aide.py': 'import jacdac\n' },
  ]) {
    const enfants = bus({ ...fichiers, 'package.json': DECLARATION });
    assert.equal(attributs(enfants[1]).dependances, '["jacdac"]');
  }
});

test('sample : sans bibliothèque, pas d’attribut dependances=', () => {
  assert.equal('dependances' in attributs(bus({ 'main.py': 'import led\n' })[1]), false);
});

test('sample : import et déclaration en désaccord, ou déclaration refusée → erreur', () => {
  assert.throws(() => bus({ 'main.py': 'import jacdac\n' }), /sans la déclarer/);
  assert.throws(
    () => bus({ 'main.py': 'import aide\n', 'aide.py': 'import jacdac_slider\n' }),
    /sans la déclarer/,
  );
  const declare = { 'package.json': DECLARATION };
  assert.throws(() => bus({ 'main.py': 'import led\n', ...declare }), /n'importe pas/);
  // Le module vient du dossier du programme, pas de la bibliothèque.
  const fourni = { 'main.py': 'import jacdac\n', 'jacdac.py': 'X = 1\n' };
  assert.equal('dependances' in attributs(bus(fourni)[1]), false);
  assert.throws(() => bus({ ...fourni, ...declare }), /n'importe pas/);
  assert.throws(
    () => bus({ 'main.py': 'import jacdac\n', 'package.json': '{"deps": [["autre", "latest"]]}' }),
    /activites\/bus\/package\.json : dépendance inconnue/,
  );
});

test('sample : norun l’emporte sur la bibliothèque', () => {
  assert.equal(bus({ 'main.py': 'import jacdac\n', 'package.json': '{' }, 'norun').length, 1);
});

test('placeSurRam : blocs de 512 octets par fichier, taille en UTF-8', () => {
  const { placeSurRam, SEUIL_RAM_OCTETS } = remarkMicropythonRun;
  assert.equal(placeSurRam('', []), 0);
  assert.equal(placeSurRam('a'.repeat(512), []), 512);
  assert.equal(placeSurRam('a'.repeat(513), [{ contenu: 'b' }]), 1536);
  assert.equal(placeSurRam('é'.repeat(256), []), 512);
  assert.equal(placeSurRam('é'.repeat(257), []), 1024);
  assert.equal(SEUIL_RAM_OCTETS, 24576);
});

// Bouton « Simuler » : l'outil de lecture de l'archive de la carte simulée, remplacé ici par un
// module qui rend les noms des fichiers reçus.
const OUTIL = '.external/steami-demo/outils/lecture.mjs';
function racineSimuler({ outil = true } = {}) {
  const racine = racineBus({
    'main.py': '"""Docstring."""\n\nimport aide\n',
    'aide.py': 'X = 1\n',
    'main-vittascience.py': 'print(2)\n',
  });
  if (outil) {
    fs.mkdirSync(path.join(racine, path.dirname(OUTIL)), { recursive: true });
    fs.writeFileSync(
      path.join(racine, OUTIL),
      'export const lireProgramme = (f) => ({ capteurs: f.map((x) => `${x.nom}:${x.contenu}`) });\n',
    );
  }
  return racine;
}
async function transformerSimuler(racine, meta, bloc) {
  const { tree, file } = bloc
    ? page(racine, { lang: 'python', meta, value: bloc })
    : pageSample(racine, 'activites/bus', meta);
  remarkCodeFile()(tree, file);
  await remarkMicropythonRun()(tree, file);
  return tree.children;
}

test('simuler : la consigne et ce dont le programme se sert, sans la variante Vittascience', async () => {
  const enfants = await transformerSimuler(
    racineSimuler(),
    'simuler consigne="Tenir A, puis relâcher. Perdu ? MENU."',
  );
  assert.equal(enfants[0].meta, undefined);
  assert.deepEqual(JSON.parse(attributs(enfants[1]).simulation), {
    consigne: 'Tenir A, puis relâcher. Perdu ? MENU.',
    lecture: { capteurs: ['main.py:import aide', 'aide.py:X = 1\n'] },
  });
});

test('simuler : aussi sur un bloc écrit dans la page, et dans une citation', async () => {
  const racine = racineSimuler();
  const [, composant] = await transformerSimuler(
    racine,
    'run simuler consigne="Voir."',
    'print(1)',
  );
  assert.deepEqual(JSON.parse(attributs(composant).simulation).lecture, {
    capteurs: ['main.py:print(1)'],
  });
  const { tree, file } = page(racine, { lang: 'python', meta: 'run simuler consigne="Voir."' });
  const citation = { type: 'blockquote', children: [{ ...tree.children[0], value: 'print(1)' }] };
  await remarkMicropythonRun()({ type: 'root', children: [citation] }, file);
  assert.ok('simulation' in attributs(citation.children[1]));
});

test('sans simuler : pas d’attribut, et l’outil de lecture n’est pas demandé', async () => {
  const enfants = await transformerSimuler(racineSimuler({ outil: false }), '');
  assert.equal('simulation' in attributs(enfants[1]), false);
});

test('simuler : refusé sans consigne, sans bouton, ou sans l’archive', async () => {
  const racine = racineSimuler();
  const refuse = (meta, motif, bloc) =>
    assert.rejects(async () => transformerSimuler(racine, meta, bloc), motif);
  await refuse('simuler', /software\/essai\.md.*consigne/s);
  await refuse('simuler consigne=" "', /consigne/);
  await refuse('consigne="Voir."', /simuler/);
  await refuse('norun simuler consigne="Voir."', /norun/);
  await refuse('simuler consigne="Voir."', /`run`/, 'print(1)');
  await assert.rejects(
    async () =>
      transformerSimuler(racineSimuler({ outil: false }), 'simuler consigne="Voir."', undefined),
    /prebuild/,
  );
});

test('sample : avec modulesParPrefixe, un module jacdac_… est reconnu sans le clone de la bibliothèque', () => {
  const sansClone = () => {
    const racine = racineBus({ 'main.py': 'import jacdac_slider\n', 'package.json': DECLARATION });
    fs.rmSync(path.join(racine, LIB), { recursive: true });
    return pageSample(racine, 'activites/bus');
  };
  const enfants = transformer(sansClone(), { modulesParPrefixe: true });
  assert.equal(attributs(enfants[1]).dependances, '["jacdac"]');
});

test('sample : avec modulesParPrefixe, une bibliothèque importée sans être déclarée est refusée', () => {
  const racine = racineBus({ 'main.py': 'import jacdac_slider\n' });
  fs.rmSync(path.join(racine, LIB), { recursive: true });
  const refusee = () =>
    transformer(pageSample(racine, 'activites/bus'), { modulesParPrefixe: true });
  assert.throws(refusee, /importe la bibliothèque jacdac sans la déclarer/);
  assert.doesNotThrow(() => transformer(pageSample(racine, 'activites/bus')));
});
