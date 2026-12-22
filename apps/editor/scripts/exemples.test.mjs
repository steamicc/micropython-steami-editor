import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import {
  GROUPES,
  construireCatalogue,
  groupeExemple,
  lireEnTete,
  preparerExemples,
  urlExemples,
} from './exemples.mjs';
import { FORMAT_INDEX } from '../src/exemples/catalogue.mjs';
import { empreinte, empreinteScript, lireEpinglage } from './telecharger-firmware.mjs';

const ACCUEIL = 'https://wiki.steami.cc/docs/software/micropython';
const LIEN = { url: `${ACCUEIL}/io/leds#led`, page: 'LED', site: 'wiki STeaMi' };

const DEBUT = [
  'io/led',
  'io/lire-boutons',
  'io/jouer-son',
  'ecran/premier-programme',
  'ecran/montre',
  'distance/mesure',
  'mouvement/imu',
  'environnement/meteo',
];

const programme = (titre, corps = '') =>
  `"""${titre}\n\n${corps}\n\nFirmware STeaMi MicroPython v0.63.3 ou plus récent.\n"""\n\nprint(1)\n`;

// An archive as the release builds it: examples/<page>/<example>/<file>.
function archive(fichiers) {
  return zipSync({
    SHA256SUMS: strToU8('x'),
    'interfaces.json': strToU8('{}'),
    ...Object.fromEntries(Object.entries(fichiers).map(([nom, texte]) => [nom, strToU8(texte)])),
  });
}

// The eight examples of the selection, plus what each test adds.
function avecDebut(autres = {}) {
  const base = Object.fromEntries(
    DEBUT.map((id) => [`examples/${id}/main.py`, programme(`Titre : ${id}.`)]),
  );
  return archive({ ...base, ...autres });
}

const FIRMWARE = { version: 'v0.75.0', sha256: 'a'.repeat(64) };

const BIBLIOTHEQUES = {
  bibliotheques: [
    { nom: 'jacdac', fichiers: [{ nom: 'jacdac.mpy' }, { nom: 'jacdac_slider.mpy' }] },
  ],
};

const construire = (octets, pages = {}) =>
  construireCatalogue({
    archive: octets,
    pages,
    version: 'v1.38.0',
    firmware: FIRMWARE.version,
    bibliotheques: BIBLIOTHEQUES,
  });

test('a title loses its group prefix, the wording of an activity and the final period', () => {
  assert.equal(lireEnTete(programme('Écran : la montre.'), 'ecran/montre').titre, 'La montre');
  assert.equal(
    lireEnTete(programme('Activité « Dino Steam » : une course sans fin.'), 'activites/dino-steam')
      .titre,
    'Dino Steam',
  );
  assert.equal(
    lireEnTete(programme('Fiche I-Novmicro : faire clignoter une LED.'), 'inovmicro/i01-led').titre,
    'Faire clignoter une LED',
  );
});

test('the title of a program is the one of the table, not the theme of its group', () => {
  assert.equal(
    lireEnTete(programme('Distance : mesure.'), 'distance/mesure').titre,
    'Mesurer une distance',
  );
  assert.equal(
    lireEnTete(
      programme('Communication : module Jacdac Magnet Sensor.'),
      'communication/jacdac-aimant',
    ).titre,
    "Capteur d'aimant (Magnet Sensor)",
  );
  assert.equal(
    lireEnTete(programme('Écran : premier programme.'), 'ecran/premier-programme').titre,
    "Premier programme avec l'écran",
  );
});

test('the title of an example of the folder carte keeps its prefix', () => {
  assert.equal(
    lireEnTete(programme('Carte : ses propres drivers.'), 'carte/mes-drivers').titre,
    'Carte : ses propres drivers',
  );
});

test('an id is required to read a header', () => {
  assert.throws(() => lireEnTete(programme('Écran : la montre.')), TypeError);
});

test('the kit titles, the Vittascience mention and the code marks are cleaned', () => {
  assert.equal(
    lireEnTete(programme('Kit cybersécurité, chapitre 3 : premier programme.'), 'kit-cyber/ch03')
      .titre,
    'Chapitre 3 : premier programme',
  );
  assert.equal(
    lireEnTete(
      programme('Entrées-sorties : jouer un son (programme en blocs Vittascience).'),
      'io/jouer-son',
    ).titre,
    'Jouer un son',
  );
  assert.equal(
    lireEnTete(
      programme("Avancé : durée d'une boucle (`native` et `viper`)."),
      'avance/duree-boucle',
    ).titre,
    "Durée d'une boucle (native et viper)",
  );
});

test('the title of the kit loses its name, and a table settles the vague ones', () => {
  assert.equal(
    lireEnTete(
      programme("Kit cybersécurité : carte sonde de l'écouteur radio."),
      'kit-cyber/ecouteur',
    ).titre,
    "Carte sonde de l'écouteur radio",
  );
  assert.equal(
    lireEnTete(
      programme('Référence BLE : la carte compare très longuement.'),
      'ble/reference-xiaomi',
    ).titre,
    'Comparer à un thermo-hygromètre Xiaomi',
  );
});

test('the description is the first paragraph that is not about the setup', () => {
  const source = `"""IO : la LED bleue qui clignote.

Allume la LED bleue pendant 500 ms,
puis l'éteint. Boucle sans fin
(Ctrl-C pour arrêter) avec \`machine\`.

Matériel : la LED bleue
de la carte. Aucun montage.

Firmware STeaMi MicroPython v0.63.3 ou plus récent.

Lancer depuis le dossier du programme : \`mpremote mount . run main.py\`.
"""
print(1)
`;
  assert.deepEqual(lireEnTete(source, 'io/led'), {
    titre: 'La LED bleue qui clignote',
    description: "Allume la LED bleue pendant 500 ms, puis l'éteint. Boucle sans fin avec machine.",
    materiel: 'la LED bleue de la carte. Aucun montage.',
  });
});

test('a program without a Matériel paragraph has an empty one, and a citation is no description', () => {
  const source = `"""Kit cybersécurité, chapitre 4 : carte client.

D'après le livret Kit cybersécurité de Vittascience, chapitre 4, CC BY-NC-SA.

Carte client (l'application bancaire).
"""
`;
  const en = lireEnTete(source, 'kit-cyber/ch04-client');
  assert.equal(en.materiel, '');
  assert.equal(en.description, "Carte client (l'application bancaire).");
});

test('a program without a docstring has no title', () => {
  assert.equal(lireEnTete('print(1)\n', 'io/x').titre, '');
});

test('the group of an example comes from its folder, then from its name', () => {
  const attendus = {
    'io/led': 'io',
    'mcp23009e/simon': 'io',
    'ecran/montre': 'ecran',
    'gc9a01/cube-3d': 'ecran',
    'distance/mesure': 'capteurs',
    'bq27441/tamagotchi': 'capteurs',
    'activites/snake': 'activites',
    'activites/ble-beacon': 'radio',
    'activites/scenario-1-relay': 'radio',
    'ble/reference-xiaomi': 'radio',
    'communication/radio-texte': 'radio',
    'communication/jacdac-aimant': 'jacdac',
    'communication/jacdac': 'jacdac',
    'communication/i2c-interne': 'avance',
    'activites/robot-ks4034f-simple': 'robot',
    'activites/pwm-servo-sweep': 'robot',
    'inovmicro/i01-led': 'inovmicro',
    'kit-cyber/ch03-premier-programme': 'cyber',
    'daplink-flash/sensor-log': 'stockage',
    'avance/timer': 'avance',
    'bases/listes': 'bases',
    'projets/lucioles': 'projets',
  };
  for (const [id, groupe] of Object.entries(attendus)) assert.equal(groupeExemple(id), groupe, id);
});

test('the groups are in the order of the catalogue', () => {
  assert.deepEqual(
    GROUPES.map((g) => g.cle),
    [
      'bases',
      'io',
      'ecran',
      'capteurs',
      'projets',
      'activites',
      'radio',
      'jacdac',
      'robot',
      'inovmicro',
      'cyber',
      'stockage',
      'avance',
    ],
  );
  assert.ok(GROUPES.every((g) => g.nom));
});

test('the catalogue lists the examples, their modules and their link', () => {
  const { index, exemples } = construire(
    avecDebut({
      'examples/io/leds-boutons/main.py': programme(
        'Activité « LED et boutons » : A allume.',
        'Appuyer.',
      ),
      'examples/io/leds-boutons/aide.py': 'x = 1\n',
      'examples/io/leds-boutons/main-vittascience.py': 'blocs\n',
      'examples/io/leds-boutons/fiche.md': '# fiche\n',
      'examples/io/leds-boutons/zz.py': 'z = 1\n',
    }),
    { 'io/leds-boutons': { ...LIEN, confirmation: 'Débrancher', essai: 'taille' } },
  );
  assert.equal(index.version, 'v1.38.0');
  assert.equal(index.format, FORMAT_INDEX);
  const e = index.exemples.find((x) => x.id === 'io/leds-boutons');
  assert.deepEqual(e, {
    id: 'io/leds-boutons',
    groupe: 'io',
    titre: 'LED et boutons',
    description: 'Appuyer.',
    materiel: '',
    fichiers: ['main.py', 'aide.py', 'zz.py'],
    lien: LIEN,
    confirmation: 'Débrancher',
    essai: 'taille',
  });
  assert.deepEqual(
    exemples.get('io/leds-boutons').fichiers.map((f) => f.nom),
    ['main.py', 'aide.py', 'zz.py'],
  );
  assert.equal(exemples.get('io/leds-boutons').fichiers[1].contenu, 'x = 1\n');
  assert.equal(exemples.get('io/leds-boutons').id, 'io/leds-boutons');
  assert.deepEqual(index.debut, DEBUT);
  assert.equal(index.exemples.length, DEBUT.length + 1);
  assert.deepEqual(index.groupes, GROUPES);
});

test('an example with no entry in the pages gets the home page of the wiki', () => {
  const { index } = construire(avecDebut());
  assert.deepEqual(index.exemples[0].lien, {
    url: ACCUEIL,
    page: 'MicroPython',
    site: 'wiki STeaMi',
  });
  assert.equal('confirmation' in index.exemples[0], false);
});

test('an index that the editor would refuse is an error', () => {
  assert.throws(
    () => construire(avecDebut(), { 'io/led': { ...LIEN, url: 'ftp://wiki' } }),
    /the editor would refuse/,
  );
});

test('examples written for the older boards are marked', () => {
  const ids = [
    'apds9960/color-lamp',
    'lumiere/couleur',
    'wsen-hids/data-logger',
    'wsen-pads/weather-station',
    'ssd1327/blink-animation',
    'stockage/modifier-configuration-v1a',
    'stockage/modifier-configuration-v1b',
    'stockage/modifier-configuration-v1c',
    'bme280/weather-station',
  ];
  const { index } = construire(
    avecDebut(
      Object.fromEntries(
        ids.map((id, i) => [`examples/${id}/main.py`, programme(`A : titre ${i}.`)]),
      ),
    ),
  );
  const revisions = Object.fromEntries(index.exemples.map((x) => [x.id, x.revisions]));
  for (const id of ids.slice(0, 5)) assert.deepEqual(revisions[id], ['V1a', 'V1b'], id);
  assert.deepEqual(revisions['stockage/modifier-configuration-v1a'], ['V1a']);
  assert.deepEqual(revisions['stockage/modifier-configuration-v1b'], ['V1b']);
  // Those that run on the V1c say nothing.
  for (const id of ids.slice(7)) assert.equal(revisions[id], undefined, id);
});

test('a path outside examples/, a malformed id or a malformed file name is an error', () => {
  const cas = {
    'examples/../x/main.py': /unexpected path.*\.\.\/x/,
    '../x/main.py': /unexpected path.*\.\.\/x/,
    'examples/Io/led/main.py': /invalid example id "Io\/led"/,
    'examples/io/le d/main.py': /invalid example id "io\/le d"/,
    'examples/io/a/b/main.py': /unexpected path.*io\/a\/b\/main\.py/,
    'examples/io/main.py': /unexpected path.*io\/main\.py/,
    'examples/io/a/mauvais nom.py': /invalid file name.*mauvais nom/,
    'examples/io/a/.cache.py': /invalid file name.*\.cache/,
    'examples/io/a/boot.py': /boot\.py is not allowed.*io\/a/,
    'examples/io/a/Boot.py': /boot\.py is not allowed.*io\/a/,
  };
  for (const [nom, message] of Object.entries(cas)) {
    assert.throws(() => construire(avecDebut({ [nom]: programme('A : b.') })), message, nom);
  }
});

const PAQUET = '{ "deps": [["github:steamicc/micropython-steami-lib/lib/jacdac", "latest"]] }';

test('an example that declares a served library is listed, without its package.json', () => {
  const { index, exemples } = construire(
    avecDebut({
      'examples/io/module/main.py': `${programme('IO : module.')}import jacdac_slider\n`,
      'examples/io/module/package.json': PAQUET,
    }),
  );
  const e = index.exemples.find((x) => x.id === 'io/module');
  assert.deepEqual(e.fichiers, ['main.py']);
  assert.equal('essai' in e, false);
  assert.deepEqual(
    exemples.get('io/module').fichiers.map((f) => f.nom),
    ['main.py'],
  );
});

test('the libraries declared are those that the program imports, or the build fails', () => {
  const avec = (main, autres = {}) =>
    construire(
      avecDebut({
        'examples/io/module/main.py': `${programme('IO : module.')}${main}`,
        ...autres,
      }),
    );
  const declare = { 'examples/io/module/package.json': PAQUET };
  assert.throws(() => avec('import jacdac\n'), /^Error: io\/module: imports jacdac.*declares none/);
  assert.throws(() => avec('', declare), /^Error: io\/module: imports none.*declares jacdac/);
  // By another file of the example.
  assert.ok(avec('import aide\n', { ...declare, 'examples/io/module/aide.py': 'import jacdac\n' }));
});

test('another package.json, or one out of an example, is an error', () => {
  const cas = [
    ['examples/io/module/package.json', PAQUET.replace('lib/jacdac', 'lib/autre'), /^io\/module: /],
    ['examples/io/module/package.json', PAQUET.replace('latest', 'v0.75.0'), /^io\/module: /],
    ['examples/io/module/package.json', '{}', /^io\/module: /],
    ['examples/io/module/package.json', '{', /^io\/module: /],
    ['examples/io/package.json', PAQUET, /unexpected path/],
    ['examples/io/module/lib/package.json', PAQUET, /unexpected path/],
  ];
  for (const [nom, texte, message] of cas) {
    assert.throws(
      () =>
        construire(
          avecDebut({ 'examples/io/module/main.py': programme('IO : module.'), [nom]: texte }),
        ),
      (e) => message.test(e.message),
      `${nom} ${texte}`,
    );
  }
});

test('an example of the selection missing from the archive is an error', () => {
  const sans = zipSync({ 'examples/io/led/main.py': strToU8(programme('IO : a.')) });
  assert.throws(() => construire(sans), /io\/lire-boutons/);
});

test('an example without a docstring is an error that names it', () => {
  assert.throws(
    () => construire(avecDebut({ 'examples/io/vide/main.py': 'print(1)\n' })),
    /io\/vide.*docstring/,
  );
});

test('an example that needs a firmware newer than the pinned one is an error that names it', () => {
  const avec = (firmware) =>
    construire(
      avecDebut({
        'examples/io/neuf/main.py': `"""IO : neuf.\n\nFirmware STeaMi\nMicroPython ${firmware} ou plus récent.\n"""\n`,
      }),
    );
  for (const firmware of ['v0.75.1', 'v0.100.0', 'v1.0.0']) {
    assert.throws(
      () => avec(firmware),
      (e) => e.message.startsWith('io/neuf: ') && e.message.includes(`${firmware}, `),
      firmware,
    );
  }
  for (const firmware of ['v0.75.0', 'v0.74.10', 'v0.9.0']) assert.ok(avec(firmware));
});

test('two examples of a group with the same title are an error', () => {
  assert.throws(
    () =>
      construire(
        avecDebut({
          'examples/io/a/main.py': programme('IO : pareil.'),
          'examples/io/b/main.py': programme('IO : pareil.'),
        }),
      ),
    /io\/a.*io\/b|same title/,
  );
});

test('the pinned file of the repository is valid', async () => {
  const json = JSON.parse(
    await readFile(new URL('../epinglage/exemples.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(lireEpinglage(json, 'exemples.json'), json);
  assert.equal(
    urlExemples(json.version),
    `https://github.com/steamicc/micropython-steami-sample/releases/download/${json.version}/steami-micropython-exemples-${json.version}.zip`,
  );
});

// --- preparerExemples ---------------------------------------------------------

const ZIP = avecDebut();
const EPINGLAGE = { version: 'v1.38.0', sha256: empreinte(ZIP) };

const reponse = (contenu, status = 200) => ({
  ok: status === 200,
  status,
  arrayBuffer: async () =>
    contenu.buffer.slice(contenu.byteOffset, contenu.byteOffset + contenu.length),
});

function fauxFetch(contenu, status = 200) {
  const appels = [];
  return {
    appels,
    recuperer: async (url) => {
      appels.push(url);
      return reponse(contenu, status);
    },
  };
}

async function dossierTemporaire(t) {
  const racine = await mkdtemp(join(tmpdir(), 'exemples-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  return join(racine, 'exemples');
}

test('the archive is downloaded, checked and written as one json per example', async (t) => {
  const dossier = await dossierTemporaire(t);
  const { recuperer, appels } = fauxFetch(ZIP);
  const r = await preparerExemples({
    epinglage: EPINGLAGE,
    firmware: FIRMWARE,
    bibliotheques: BIBLIOTHEQUES,
    pages: {},
    dossier,
    recuperer,
  });
  assert.deepEqual(r, { telecharge: true });
  assert.deepEqual(appels, [urlExemples('v1.38.0')]);
  const index = JSON.parse(await readFile(join(dossier, 'index.json'), 'utf8'));
  assert.equal(index.exemples.length, 8);
  const montre = JSON.parse(await readFile(join(dossier, 'ecran', 'montre.json'), 'utf8'));
  assert.equal(montre.id, 'ecran/montre');
  assert.equal(montre.fichiers[0].nom, 'main.py');
  assert.match(montre.fichiers[0].contenu, /^"""Titre : ecran\/montre\./);
});

test('a sha256 that differs is refused and the folder is left as it was', async (t) => {
  const dossier = await dossierTemporaire(t);
  const bon = fauxFetch(ZIP);
  await preparerExemples({
    epinglage: EPINGLAGE,
    firmware: FIRMWARE,
    bibliotheques: BIBLIOTHEQUES,
    pages: {},
    dossier,
    recuperer: bon.recuperer,
  });
  const avant = await readFile(join(dossier, 'index.json'), 'utf8');
  const mauvais = fauxFetch(Buffer.from('autre chose'));
  await assert.rejects(
    preparerExemples({
      epinglage: { ...EPINGLAGE, version: 'v1.39.0' },
      pages: {},
      firmware: FIRMWARE,
      bibliotheques: BIBLIOTHEQUES,
      dossier,
      recuperer: mauvais.recuperer,
    }),
    /sha256/,
  );
  assert.equal(await readFile(join(dossier, 'index.json'), 'utf8'), avant);
  assert.deepEqual((await readdir(join(dossier, '..'))).sort(), ['exemples']);
});

test('a first download that fails leaves no folder', async (t) => {
  const dossier = await dossierTemporaire(t);
  const { recuperer } = fauxFetch(Buffer.alloc(0), 404);
  await assert.rejects(
    preparerExemples({
      epinglage: EPINGLAGE,
      firmware: FIRMWARE,
      bibliotheques: BIBLIOTHEQUES,
      pages: {},
      dossier,
      recuperer,
    }),
    /404/,
  );
  await assert.rejects(stat(dossier));
  assert.deepEqual(await readdir(join(dossier, '..')), []);
});

test('a catalogue error leaves the folder as it was', async (t) => {
  const dossier = await dossierTemporaire(t);
  await preparerExemples({
    epinglage: EPINGLAGE,
    pages: {},
    firmware: FIRMWARE,
    bibliotheques: BIBLIOTHEQUES,
    dossier,
    recuperer: fauxFetch(ZIP).recuperer,
  });
  const avant = await readFile(join(dossier, 'index.json'), 'utf8');
  const mauvais = archive({ 'examples/io/led/main.py': programme('IO : a.') });
  await assert.rejects(
    preparerExemples({
      epinglage: { version: 'v1.39.0', sha256: empreinte(mauvais) },
      pages: {},
      firmware: FIRMWARE,
      bibliotheques: BIBLIOTHEQUES,
      dossier,
      recuperer: fauxFetch(mauvais).recuperer,
    }),
    /io\/lire-boutons/,
  );
  assert.equal(await readFile(join(dossier, 'index.json'), 'utf8'), avant);
  assert.equal((await readdir(dossier)).includes('io'), true);
  assert.deepEqual((await readdir(join(dossier, '..'))).sort(), ['exemples']);
});

test('a folder that is already right downloads nothing', async (t) => {
  const dossier = await dossierTemporaire(t);
  await preparerExemples({
    epinglage: EPINGLAGE,
    pages: {},
    firmware: FIRMWARE,
    bibliotheques: BIBLIOTHEQUES,
    dossier,
    recuperer: fauxFetch(ZIP).recuperer,
  });
  const hors = fauxFetch(ZIP);
  const r = await preparerExemples({
    epinglage: EPINGLAGE,
    pages: {},
    firmware: FIRMWARE,
    bibliotheques: BIBLIOTHEQUES,
    dossier,
    recuperer: hors.recuperer,
  });
  assert.deepEqual(r, { telecharge: false });
  assert.deepEqual(hors.appels, []);
});

test('a changed pages file or a changed script rebuilds the folder', async (t) => {
  const dossier = await dossierTemporaire(t);
  const base = { epinglage: EPINGLAGE, firmware: FIRMWARE, bibliotheques: BIBLIOTHEQUES, dossier };
  await preparerExemples({ ...base, pages: {}, recuperer: fauxFetch(ZIP).recuperer });

  const autres = fauxFetch(ZIP);
  const pages = { 'ecran/montre': { ...LIEN, url: `${ACCUEIL}/ecran#montre` } };
  assert.deepEqual(await preparerExemples({ ...base, pages, recuperer: autres.recuperer }), {
    telecharge: true,
  });
  const index = JSON.parse(await readFile(join(dossier, 'index.json'), 'utf8'));
  assert.equal(
    index.exemples.find((x) => x.id === 'ecran/montre').lien.url,
    pages['ecran/montre'].url,
  );

  const script = fauxFetch(ZIP);
  await preparerExemples({ ...base, pages, script: 'autre version', recuperer: script.recuperer });
  assert.equal(script.appels.length, 1);
  const encore = fauxFetch(ZIP);
  await preparerExemples({ ...base, pages, script: 'autre version', recuperer: encore.recuperer });
  assert.equal(encore.appels.length, 0);
});

test('a changed firmware pin checks the examples again', async (t) => {
  const dossier = await dossierTemporaire(t);
  const base = { epinglage: EPINGLAGE, pages: {}, dossier, bibliotheques: BIBLIOTHEQUES };
  await preparerExemples({ ...base, firmware: FIRMWARE, recuperer: fauxFetch(ZIP).recuperer });
  const ancien = { ...FIRMWARE, version: 'v0.62.0' };
  await assert.rejects(
    preparerExemples({ ...base, firmware: ancien, recuperer: fauxFetch(ZIP).recuperer }),
    /needs the firmware v0\.63\.3/,
  );
});

test('the hash of the script follows it and the files it imports', async (t) => {
  const racine = await mkdtemp(join(tmpdir(), 'exemples-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  const script = join(racine, 'script.mjs');
  const regles = join(racine, 'regles.mjs');
  await writeFile(
    script,
    "import { join } from 'node:path';\nimport {\n  A,\n} from './regles.mjs';\n",
  );
  await writeFile(regles, 'export const A = 1;\n');
  const avant = empreinteScript(script);
  assert.equal(empreinteScript(script), avant);
  await writeFile(regles, 'export const A = 2;\n');
  const apres = empreinteScript(script);
  assert.notEqual(apres, avant);
  await writeFile(script, "import { A } from './regles.mjs';\n");
  assert.notEqual(empreinteScript(script), apres);
});

test('a malformed pin is refused', () => {
  assert.throws(() =>
    lireEpinglage({ version: '1.38', sha256: EPINGLAGE.sha256 }, 'exemples.json'),
  );
  assert.throws(() => lireEpinglage({ version: 'v1.38.0', sha256: 'abc' }, 'exemples.json'));
});
