import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installerDependances } from '@steamicc/board-connection/dependances';
import { TEXTES } from '../textes/fr.mjs';
import {
  bibliothequesDuProjet,
  creerBibliotheques,
  creerChargeurBibliotheques,
  dependancesPour,
  ErreurBibliotheques,
  FORMAT_BIBLIOTHEQUES,
  indexValide,
} from './bibliotheques.mjs';

const VERSION = 'v0.75.0';
const fichier = (nom) => ({ nom, taille: 3, sha256: 'a'.repeat(64) });
const INDEX = {
  format: FORMAT_BIBLIOTHEQUES,
  version: VERSION,
  bibliotheques: [
    { nom: 'jacdac', fichiers: ['jacdac.mpy', 'jacdac_slider.mpy'].map(fichier) },
    { nom: 'autre', fichiers: [fichier('autre.mpy')] },
  ],
};
const BASE = '/bibliotheques/';

const reponse = (corps, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (corps instanceof Error) throw corps;
    return corps;
  },
  arrayBuffer: async () => new Uint8Array(corps).buffer,
});

const chargeur = (recuperer) =>
  creerChargeurBibliotheques({ base: BASE, version: VERSION, recuperer });
const type = (t, texte) => (e) =>
  e instanceof ErreurBibliotheques &&
  e.type === t &&
  e.message === texte &&
  e.recharger === (t === 'format');

test('the index is read once, checked with the server', async () => {
  const appels = [];
  const c = chargeur(async (...a) => {
    appels.push(a);
    return reponse(INDEX);
  });
  const [a, b] = await Promise.all([c.index(), c.index()]);
  assert.equal(a, INDEX);
  assert.equal(b, INDEX);
  assert.equal(await c.index(), INDEX);
  assert.equal(appels.length, 1);
  assert.equal(appels[0][0], '/bibliotheques/index.json');
  assert.equal(appels[0][1].cache, 'no-cache');
});

test('a failure says to check the connection, and is not remembered', async () => {
  const echecs = [
    () => Promise.reject(new TypeError('offline')),
    () => reponse({}, 404),
    () => reponse({}, 500),
    () => reponse(new SyntaxError('<html>')),
    () => reponse(null),
  ];
  for (const echec of echecs) {
    let premier = true;
    const c = chargeur(async () => {
      if (!premier) return reponse(INDEX);
      premier = false;
      return echec();
    });
    await assert.rejects(c.index(), type('reseau', TEXTES.bibliothequesReseau));
    assert.equal(await c.index(), INDEX);
  }
});

// A server that takes the request and never answers, or never ends its answer.
const sansFin = (signal) =>
  new Promise((_, rejeter) => {
    signal.addEventListener('abort', () => rejeter(signal.reason));
  });

test('an index that never comes is given up after a delay, then asked again', async () => {
  for (const muet of [
    (signal) => sansFin(signal),
    async (signal) => ({ ...reponse(INDEX), json: () => sansFin(signal) }),
  ]) {
    let premier = true;
    const c = creerChargeurBibliotheques({
      base: BASE,
      version: VERSION,
      delai: 20,
      recuperer: (url, { signal }) => {
        if (!premier) return Promise.resolve(reponse(INDEX));
        premier = false;
        return muet(signal);
      },
    });
    const garde = setTimeout(() => {}, 5000); // the timer of a signal keeps no process alive
    await assert.rejects(c.index(), type('reseau', TEXTES.bibliothequesReseau));
    clearTimeout(garde);
    assert.equal(await c.index(), INDEX);
  }
});

test('an index of another format or of another firmware asks to reload the page', async () => {
  const autres = [
    { ...INDEX, format: FORMAT_BIBLIOTHEQUES + 1 },
    { ...INDEX, format: undefined },
    { ...INDEX, version: 'v0.76.0' },
    { ...INDEX, bibliotheques: [{ nom: 'jacdac', fichiers: [] }] },
  ];
  for (const autre of autres) {
    await assert.rejects(
      chargeur(async () => reponse(autre)).index(),
      type('format', TEXTES.bibliothequesMisAJour),
    );
  }
});

test('a malformed library refuses the index', () => {
  assert.equal(indexValide(INDEX), true);
  const bon = fichier('a.mpy');
  for (const bibliotheques of [
    undefined,
    {},
    [],
    [null],
    [{ nom: '../x', fichiers: [bon] }],
    [{ nom: 'a' }],
    [{ nom: 'a', fichiers: [null] }],
    [{ nom: 'a', fichiers: [{ ...bon, nom: '../a.mpy' }] }],
    [{ nom: 'a', fichiers: [{ ...bon, nom: 'a.py' }] }],
    [{ nom: 'a', fichiers: [{ ...bon, taille: '3' }] }],
    [{ nom: 'a', fichiers: [{ ...bon, sha256: 'abc' }] }],
  ]) {
    assert.equal(indexValide({ ...INDEX, bibliotheques }), false, JSON.stringify(bibliotheques));
  }
  assert.equal(indexValide(null), false);
});

// --- Libraries of a project ---------------------------------------------------

const projet = (fichiers) => ({
  fichiers: Object.entries(fichiers).map(([nom, contenu]) => ({ nom, contenu })),
});
const duCode = (contenu) => bibliothequesDuProjet(projet({ 'main.py': contenu }), INDEX);

test('every way to import a library finds it', () => {
  for (const code of [
    'import jacdac',
    'import jacdac as j',
    'import jacdac.x',
    'import jacdac_slider', // a module of the library, not its name
    'import time, jacdac',
    'import time as t, jacdac as j, os',
    'import time; import jacdac',
    'from jacdac import Jacdac',
    'from jacdac import *',
    'from jacdac.x import y',
    'from jacdac import (\n    Jacdac,  # comment\n    Service,\n)',
    'from jacdac \\\n    import Jacdac',
    'import time, \\\n    jacdac',
    'import time\r\nimport jacdac\r\n',
    '\uFEFFimport jacdac', // a file saved with a BOM
    '\uFEFFfrom jacdac import Jacdac\n',
    'try:\n    import jacdac\nexcept ImportError:\n    pass',
    'def f():\n    if x: import jacdac',
    // A program being written: what is around does not matter.
    'import jacdac\nprint(',
    'def f(\nimport jacdac\n',
    'import\nimport jacdac',
  ]) {
    assert.deepEqual(duCode(code), ['jacdac'], code);
  }
});

test('what is not the import of a library is ignored', () => {
  for (const code of [
    '',
    'print(1)',
    '# import jacdac',
    'x = 1  # import jacdac',
    '"import jacdac"',
    '"""\nimport jacdac\n"""',
    "s = '''\nfrom jacdac import x\n'''",
    'import os as jacdac',
    'import os.jacdac',
    'from os import jacdac',
    'from os import (\n  jacdac,\n)',
    'from . import jacdac',
    'from .jacdac import x',
    'from ..jacdac import x',
    'from ...jacdac import x',
    'import jacdac2',
    'import Jacdac',
    'jacdac = 1',
    'import',
    'from',
  ]) {
    assert.deepEqual(duCode(code), [], code);
  }
});

test('a module provided by the project is the one of the project', () => {
  const de = (fichiers) => bibliothequesDuProjet(projet(fichiers), INDEX);
  assert.deepEqual(de({ 'main.py': 'import jacdac', 'jacdac.py': 'x = 1' }), []);
  // Its other modules still come from the library.
  assert.deepEqual(de({ 'main.py': 'import jacdac, jacdac_slider', 'jacdac.py': 'x = 1' }), [
    'jacdac',
  ]);
  assert.deepEqual(de({ 'main.py': 'import jacdac_slider', 'jacdac_slider.py': 'import jacdac' }), [
    'jacdac',
  ]);
  // /ram, where Essayer puts the files, makes a difference between cases.
  assert.deepEqual(de({ 'main.py': 'import jacdac', 'Jacdac.py': '' }), ['jacdac']);
  assert.deepEqual(de({ 'main.py': 'import jacdac', 'jacdac.txt': '' }), ['jacdac']);
});

// The firmware may hold the base of a library, jacdac.mpy: the release then lists the
// drivers only.
test('the name of a library counts, even when none of its files has it', () => {
  const index = { bibliotheques: [{ nom: 'jacdac', fichiers: [{ nom: 'jacdac_slider.mpy' }] }] };
  const de = (fichiers) => bibliothequesDuProjet(projet(fichiers), index);
  assert.deepEqual(de({ 'main.py': 'from jacdac import Slider' }), ['jacdac']);
  assert.deepEqual(de({ 'main.py': 'import jacdac_slider' }), ['jacdac']);
  assert.deepEqual(de({ 'main.py': 'import jacdac', 'jacdac.py': '' }), []);
  assert.deepEqual(de({ 'main.py': 'import time' }), []);
});

test('every Python file counts, the others do not; each library once, in the order of the index', () => {
  const de = (fichiers) => bibliothequesDuProjet(projet(fichiers), INDEX);
  assert.deepEqual(de({ 'main.py': 'import aide', 'aide.py': 'import jacdac' }), ['jacdac']);
  assert.deepEqual(de({ 'main.py': '', 'notes.txt': 'import jacdac' }), []);
  assert.deepEqual(
    de({ 'main.py': 'import autre, jacdac', 'aide.py': 'import jacdac_slider, autre' }),
    ['jacdac', 'autre'],
  );
});

// --- What a run needs -----------------------------------------------------------

// The names known at build time (vite.config.mjs), without sizes nor sha256.
const CONNUES = INDEX.bibliotheques.map(({ nom, fichiers }) => ({
  nom,
  fichiers: fichiers.map((f) => ({ nom: f.nom })),
}));
const bibliotheques = (recuperer) =>
  creerBibliotheques({ connues: CONNUES, base: BASE, version: VERSION, recuperer });

test('a project that imports none of them needs nothing, and asks for nothing', () => {
  let appels = 0;
  const b = bibliotheques(async () => {
    appels += 1;
    throw new TypeError('offline');
  });
  assert.equal(b.pour(projet({ 'main.py': 'import os' })), null);
  assert.equal(b.pour(projet({ 'main.py': 'import jacdac', 'jacdac.py': '' })), null);
  assert.equal(appels, 0);
});

test('read early, the index is asked once; the list is filled by preparer()', async () => {
  let appels = 0;
  const b = bibliotheques(async () => {
    appels += 1;
    return reponse(INDEX);
  });
  b.precharger();
  for (let i = 0; i < 2; i += 1) {
    const besoin = b.pour(projet({ 'main.py': 'import jacdac' }));
    assert.deepEqual(besoin.liste, []);
    await besoin.preparer();
    assert.deepEqual(
      besoin.liste.map((d) => [d.nom, d.fichiers.map((f) => f.nom)]),
      [['jacdac', ['jacdac.mpy', 'jacdac_slider.mpy']]],
    );
  }
  assert.equal(appels, 1);
});

test('without the index, the message names the library; the next run asks again', async () => {
  let coupe = true;
  const b = bibliotheques(async () => {
    if (coupe) throw new TypeError('offline');
    return reponse(INDEX);
  });
  b.precharger(); // its failure says nothing
  const besoin = b.pour(projet({ 'main.py': 'import jacdac' }));
  await assert.rejects(besoin.preparer(), {
    name: 'ErreurLecteur', // shown as it is by essayer()
    message: TEXTES.bibliothequesIndisponibles(['jacdac'], TEXTES.bibliothequesReseau),
  });
  assert.deepEqual(besoin.liste, []);
  coupe = false;
  const encore = b.pour(projet({ 'main.py': 'import jacdac' }));
  await encore.preparer();
  assert.equal(encore.liste.length, 1);
});

test('the index of a later deployment: the message asks to reload the page', async () => {
  const b = bibliotheques(async () => reponse({ ...INDEX, version: 'v0.76.0' }));
  await assert.rejects(b.pour(projet({ 'main.py': 'import jacdac' })).preparer(), {
    message: TEXTES.bibliothequesIndisponibles(['jacdac'], TEXTES.bibliothequesMisAJour),
  });
});

// --- The argument of essayer() --------------------------------------------------

const sha256 = async (octets) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', octets)).toString('hex');

test('the dependencies are the files of the libraries, read from the site when asked', async () => {
  const appels = [];
  const options = {
    base: BASE,
    recuperer: async (...a) => {
      appels.push(a);
      return reponse([1, 2, 3]);
    },
  };
  assert.deepEqual(dependancesPour([], INDEX, options), []);
  const [jacdac, ...autres] = dependancesPour(['jacdac'], INDEX, options);
  assert.deepEqual(autres, []);
  assert.equal(jacdac.nom, 'jacdac');
  assert.deepEqual(
    jacdac.fichiers.map(({ nom, sha256: s }) => [nom, s]),
    INDEX.bibliotheques[0].fichiers.map(({ nom, sha256: s }) => [nom, s]),
  );
  assert.deepEqual(appels, []);
  assert.deepEqual(await jacdac.fichiers[1].lire(), new Uint8Array([1, 2, 3]));
  assert.equal(appels.length, 1);
  assert.equal(appels[0][0], '/bibliotheques/jacdac/jacdac_slider.mpy');
  assert.equal(appels[0][1].cache, 'no-cache');
});

test('a name that the index does not hold is an error', () => {
  assert.throws(
    () => dependancesPour(['inconnue'], INDEX, { base: BASE }),
    type('format', TEXTES.bibliothequesMisAJour),
  );
});

test('offline or refused, a file says to check the connection', async () => {
  for (const recuperer of [
    async () => {
      throw new TypeError('offline');
    },
    async () => reponse([], 500),
    async () => ({ ...reponse([]), arrayBuffer: () => Promise.reject(new TypeError('cut')) }),
  ]) {
    const [{ fichiers }] = dependancesPour(['autre'], INDEX, { base: BASE, recuperer });
    await assert.rejects(fichiers[0].lire(), type('reseau', TEXTES.bibliothequesReseau));
  }
});

test('through the package: the right files are written, those of another deployment are not', async () => {
  const bon = new Uint8Array([1, 2, 3]);
  const index = {
    ...INDEX,
    bibliotheques: [
      { nom: 'autre', fichiers: [{ nom: 'autre.mpy', taille: 3, sha256: await sha256(bon) }] },
    ],
  };
  const installer = async (recuperer) => {
    const ecrits = [];
    const repl = {
      empreintesLib: async (noms) => Object.fromEntries(noms.map((n) => [n, null])),
      ecrireFichier: async (chemin, contenu) => ecrits.push([chemin, contenu]),
    };
    const dependances = dependancesPour(['autre'], index, { base: BASE, recuperer });
    let erreur = null;
    await installerDependances(repl, dependances).catch((e) => {
      erreur = e.message;
    });
    return { ecrits, erreur };
  };
  assert.deepEqual(await installer(async () => reponse(bon)), {
    ecrits: [['/flash/lib/autre.mpy', bon]],
    erreur: null,
  });
  // Changed, or removed, since the index was read.
  for (const autre of [reponse([9]), reponse([], 404)]) {
    const { ecrits, erreur } = await installer(async () => autre);
    assert.deepEqual(ecrits, []);
    assert.match(erreur, /recharger la page/);
  }
});

// --- The drivers of the V1a and V1b boards -------------------------------------

const PILOTE = {
  nom: 'wsen_pads',
  condition: 'v1ab',
  fichiers: ['wsen_pads/__init__.mpy', 'wsen_pads/device.mpy'].map(fichier),
};
const AVEC_PILOTE = { ...INDEX, bibliotheques: [...INDEX.bibliotheques, PILOTE] };

test('a driver of the V1a and V1b boards: files in its folder, one known condition', () => {
  assert.equal(indexValide(AVEC_PILOTE), true);
  const bon = fichier('a/b.mpy');
  for (const b of [
    { ...PILOTE, condition: 'v1c' },
    { ...PILOTE, condition: true },
    { ...PILOTE, fichiers: [fichier('a/b/c.mpy')] },
    { ...PILOTE, fichiers: [fichier('../a.mpy')] },
    { ...PILOTE, fichiers: [fichier('/a.mpy')] },
    { ...PILOTE, fichiers: [fichier('a/')] },
    { nom: 'a', condition: null, fichiers: [bon] },
  ]) {
    assert.equal(
      indexValide({ ...INDEX, bibliotheques: [...INDEX.bibliotheques, b] }),
      false,
      JSON.stringify(b),
    );
  }
});

test('a driver is not one of the libraries that a program imports', () => {
  const p = projet({ 'main.py': 'import wsen_pads\nimport jacdac' });
  assert.deepEqual(bibliothequesDuProjet(p, AVEC_PILOTE), ['jacdac']);
});

test('the drivers go with every run, with their condition and their folder', async () => {
  const appels = [];
  const b = creerBibliotheques({
    connues: AVEC_PILOTE.bibliotheques,
    base: BASE,
    version: VERSION,
    recuperer: async (...a) => {
      appels.push(a[0]);
      return a[0].endsWith('index.json') ? reponse(AVEC_PILOTE) : reponse([1, 2, 3]);
    },
  });
  const seul = b.pour(projet({ 'main.py': 'import os' }));
  await seul.preparer();
  assert.deepEqual(
    seul.liste.map((d) => [d.nom, d.condition, d.fichiers.map((f) => f.nom)]),
    [['wsen_pads', 'v1ab', ['wsen_pads/__init__.mpy', 'wsen_pads/device.mpy']]],
  );
  await seul.liste[0].fichiers[1].lire();
  assert.equal(appels.at(-1), '/bibliotheques/wsen_pads/wsen_pads/device.mpy');

  const deux = b.pour(projet({ 'main.py': 'import jacdac' }));
  await deux.preparer();
  assert.deepEqual(
    deux.liste.map((d) => [d.nom, d.condition]),
    [
      ['jacdac', undefined],
      ['wsen_pads', 'v1ab'],
    ],
  );
});

test('without the index, the drivers alone say nothing; a library still does', async () => {
  const b = creerBibliotheques({
    connues: AVEC_PILOTE.bibliotheques,
    base: BASE,
    version: VERSION,
    recuperer: async () => {
      throw new TypeError('offline');
    },
  });
  const seul = b.pour(projet({ 'main.py': 'import os' }));
  await seul.preparer();
  assert.deepEqual(seul.liste, []);
  await assert.rejects(b.pour(projet({ 'main.py': 'import jacdac' })).preparer(), {
    message: TEXTES.bibliothequesIndisponibles(['jacdac'], TEXTES.bibliothequesReseau),
  });
});

test('pilotes(): null while no driver is served; otherwise the drivers, read from the index', async () => {
  const sans = creerBibliotheques({
    connues: INDEX.bibliotheques,
    base: BASE,
    version: VERSION,
    recuperer: async () => reponse(INDEX),
  });
  assert.equal(sans.pilotes, null);
  const avec = creerBibliotheques({
    connues: AVEC_PILOTE.bibliotheques,
    base: BASE,
    version: VERSION,
    recuperer: async () => reponse(AVEC_PILOTE),
  });
  assert.deepEqual(
    (await avec.pilotes()).map((d) => [d.nom, d.condition, d.fichiers.map((f) => f.nom)]),
    [['wsen_pads', 'v1ab', ['wsen_pads/__init__.mpy', 'wsen_pads/device.mpy']]],
  );
  const horsLigne = creerBibliotheques({
    connues: AVEC_PILOTE.bibliotheques,
    base: BASE,
    version: VERSION,
    recuperer: async () => {
      throw new TypeError('offline');
    },
  });
  await assert.rejects(horsLigne.pilotes(), { message: TEXTES.bibliothequesReseau });
});
