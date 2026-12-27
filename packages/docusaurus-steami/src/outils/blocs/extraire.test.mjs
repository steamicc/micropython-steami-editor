// Extraction des programmes en blocs : les samples cités par <Blocs sample="…">.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extraireBlocsIsoles, extraireProgrammes, lireCommitInterfaces } from './extraire.mjs';

const SAMPLE = '.external/micropython-steami-sample';
const DOC = '"""Affiche la version.\n\nDétails.\n"""\n\n';

// Le dossier des pages Blocs est dit par le package.json du site.
const PAQUET = JSON.stringify({ steami: { pagesBlocs: 'docs/blocs' } });
function creerRacine(fichiers) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'blocs-extraire-'));
  const tous = { 'package.json': PAQUET, ...fichiers };
  for (const [relatif, contenu] of Object.entries(tous)) {
    const absolu = path.join(racine, relatif);
    fs.mkdirSync(path.dirname(absolu), { recursive: true });
    fs.writeFileSync(absolu, contenu);
  }
  return racine;
}

const sha256 = (texte) => crypto.createHash('sha256').update(texte, 'utf-8').digest('hex');
const page = (balises) => `# Page\n\n${balises}\n`;

test('<Blocs sample> → main.py du sample sans docstring, empreinte du code affiché', async () => {
  const racine = creerRacine({
    [`${SAMPLE}/examples/carte/version/main.py`]: `${DOC}print("v1")\n`,
    'docs/blocs/carte.md': page('<Blocs sample="carte/version" alt="Blocs" />'),
  });
  assert.deepEqual(await extraireProgrammes(racine), [
    {
      sample: 'carte/version',
      fichier: 'carte__version',
      page: 'blocs/carte.md',
      source: 'main.py',
      code: 'print("v1")',
      empreinte: sha256('print("v1")'),
    },
  ]);
});

test('main-vittascience.py présent → il l’emporte sur main.py', async () => {
  const racine = creerRacine({
    [`${SAMPLE}/examples/ecran/texte/main.py`]: `${DOC}print("main")\n`,
    [`${SAMPLE}/examples/ecran/texte/main-vittascience.py`]: `${DOC}print("variante")\n`,
    'docs/blocs/ecran.md': page('<Blocs sample="ecran/texte" alt="Blocs" />'),
  });
  const [programme] = await extraireProgrammes(racine);
  assert.equal(programme.source, 'main-vittascience.py');
  assert.equal(programme.code, 'print("variante")');
});

test('docstring retirée exactement comme à l’affichage du wiki (stripSampleDocstring)', async () => {
  // Docstring suivie de code sur la même ligne : le wiki ne retire rien, ici non plus.
  const garde = `"""Doc."""  ;x = 1\nprint(x)\n`;
  const racine = creerRacine({
    [`${SAMPLE}/examples/a/garde/main.py`]: garde,
    [`${SAMPLE}/examples/a/retire/main-vittascience.py`]: "'''Doc.'''\n\n\nprint(2)\n\n",
    'docs/blocs/a.md': page(
      '<Blocs sample="a/garde" alt="A" />\n\n<Blocs sample="a/retire" alt="B" />',
    ),
  });
  const [premier, second] = await extraireProgrammes(racine);
  assert.equal(premier.code, garde.trimEnd());
  assert.equal(second.code, 'print(2)');
});

test('sample cité absent → erreur qui nomme la page et le sample', async () => {
  const racine = creerRacine({
    [`${SAMPLE}/examples/carte/version/main.py`]: 'print(1)\n',
    'docs/blocs/carte.md': page('<Blocs sample="carte/renomme" alt="Blocs" />'),
  });
  await assert.rejects(extraireProgrammes(racine), (err) => {
    assert.match(err.message, /blocs\/carte\.md/);
    assert.match(err.message, /carte\/renomme/);
    assert.match(err.message, /introuvable/);
    return true;
  });
});

test('sample exempté (blocs-exemptes.txt) mais cité → généré quand même', async () => {
  const racine = creerRacine({
    [`${SAMPLE}/blocs-exemptes.txt`]: 'ssd1327\nio/exempte  # raison\n',
    [`${SAMPLE}/examples/io/exempte/main.py`]: 'print(1)\n',
    [`${SAMPLE}/examples/ssd1327/demo/main.py`]: 'print(2)\n',
    'docs/blocs/io.md': page(
      '<Blocs sample="io/exempte" alt="A" />\n<Blocs sample="ssd1327/demo" alt="B" />',
    ),
  });
  assert.deepEqual(
    (await extraireProgrammes(racine)).map((p) => p.sample),
    ['io/exempte', 'ssd1327/demo'],
  );
});

test('balise sur plusieurs lignes, sample cité deux fois → un programme, première page', async () => {
  const racine = creerRacine({
    [`${SAMPLE}/examples/carte/version/main.py`]: 'print(1)\n',
    'docs/blocs/b.md': page('<Blocs\n  alt="Blocs"\n  sample="carte/version"\n/>'),
    'docs/blocs/a.md': page('<Blocs sample="carte/version" alt="Blocs" />'),
  });
  const programmes = await extraireProgrammes(racine);
  assert.equal(programmes.length, 1);
  assert.equal(programmes[0].page, 'blocs/a.md');
});

test('<Blocs sample> dans un bloc de code ou hors des pages Blocs → ignoré', async () => {
  const racine = creerRacine({
    'docs/blocs/a.md': page('```mdx\n<Blocs sample="x/y" alt="" />\n```'),
    'docs/blocs-autre/a.md': page('<Blocs sample="x/y" alt="" />'),
  });
  assert.deepEqual(await extraireProgrammes(racine), []);
});

test('sample mal formé ou attribut sample manquant → erreur', async () => {
  for (const balise of ['<Blocs sample="Carte/Version" alt="A" />', '<Blocs alt="A" />']) {
    const racine = creerRacine({ 'docs/blocs/a.md': page(balise) });
    await assert.rejects(extraireProgrammes(racine), /blocs\/a\.md.*<Blocs/);
  }
});

test('lireCommitInterfaces → commit de interfaces.json de l’archive du sample', () => {
  const commit = 'a'.repeat(40);
  const racine = creerRacine({
    [`${SAMPLE}/interfaces.json`]: JSON.stringify({ ref: 'x', commit }),
  });
  assert.equal(lireCommitInterfaces(racine), commit);
});

test('lireCommitInterfaces → erreur si absent ou invalide', () => {
  assert.throws(() => lireCommitInterfaces(creerRacine({})), /interfaces\.json/);
  const racine = creerRacine({ [`${SAMPLE}/interfaces.json`]: '{"commit": "main"}' });
  assert.throws(() => lireCommitInterfaces(racine), /invalide/);
});

test('fichiers et dossiers préfixés par _ ignorés (modèles de page, comme Docusaurus)', async () => {
  const racine = creerRacine({
    'docs/blocs/_template/_template.md': page('<Blocs sample="x/y" alt="" /> </br/>'),
    'docs/blocs/_brouillon.md': page('<Blocs sample="x/y" alt="" />'),
  });
  assert.deepEqual(await extraireProgrammes(racine), []);
});

test('<Bloc type> dans toute page de docs/ → blocs isolés triés par type, première page', () => {
  const racine = creerRacine({
    'docs/software/b.md': page('| a | <Bloc type="display_steami_show" /> |\n| - | - |'),
    'docs/software/a/index.md': page(
      'Texte <Bloc type="sensors_steami_humidity" /> et <Bloc type="display_steami_show" />.',
    ),
    'docs/hardware/c.mdx': page('<Bloc\n  type="display_steami_gauge"\n/>'),
  });
  assert.deepEqual(extraireBlocsIsoles(racine), [
    {
      type: 'display_steami_gauge',
      fichier: 'bloc__display_steami_gauge',
      page: 'hardware/c.mdx',
    },
    {
      type: 'display_steami_show',
      fichier: 'bloc__display_steami_show',
      page: 'software/a/index.md',
    },
    {
      type: 'sensors_steami_humidity',
      fichier: 'bloc__sensors_steami_humidity',
      page: 'software/a/index.md',
    },
  ]);
});

test('<Bloc type> dans un bloc de code, <Blocs> seul ou aucune page → aucun bloc isolé', () => {
  assert.deepEqual(extraireBlocsIsoles(creerRacine({})), []);
  const racine = creerRacine({
    'docs/a.md': page('```mdx\n<Bloc type="display_steami_show" />\n```'),
    'docs/blocs/b.md': page('<Blocs sample="x/y" alt="" />'),
  });
  assert.deepEqual(extraireBlocsIsoles(racine), []);
});

test('<Bloc> sans type ou type invalide → erreur qui nomme la page et la ligne', () => {
  for (const balise of ['<Bloc />', '<Bloc type="a/b" />', '<Bloc type={x} />']) {
    const racine = creerRacine({ 'docs/a.md': page(balise) });
    assert.throws(() => extraireBlocsIsoles(racine), /docs\/a\.md:3 : <Bloc> sans attribut type/);
  }
});
