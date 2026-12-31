// Mise à jour du manifeste des blocs (static/blocs/blocs.json).
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blocsIsolesInchanges,
  codeRegenere,
  majBlocsIsoles,
  majManifeste,
  programmesInchanges,
  serialiserManifeste,
  texteDuSvg,
} from './manifeste.mjs';

const COMMIT = 'c'.repeat(40);
const ANCIEN_COMMIT = 'a'.repeat(40);

// Sample `p/<nom>` : produits p__<nom>.py et p__<nom>.svg.
const programme = (nom, empreinte, source = 'main.py') => ({
  sample: `p/${nom}`,
  fichier: `p__${nom}`,
  page: `blocs/${nom}.md`,
  source,
  code: `print("${nom}")`,
  empreinte,
});
const entree = (nom, empreinte, interfaces, source = 'main.py') => ({
  page: `blocs/${nom}.md`,
  source,
  empreinte,
  interfaces,
});
const reussite = (nom) => ({
  input: `/tmp/x/p__${nom}.py`,
  output: `/tmp/y/p__${nom}_vitta.py`,
  blockCount: 3,
  generic: [],
  equal: true,
  error: null,
});

test('nouveau sample → entrée au chemin du sample avec page, source, empreinte et commit', () => {
  const { manifeste, echecs } = majManifeste(
    {},
    [programme('a', '1', 'main-vittascience.py')],
    [reussite('a')],
    COMMIT,
  );
  assert.deepEqual(manifeste, { 'p/a': entree('a', '1', COMMIT, 'main-vittascience.py') });
  assert.deepEqual(echecs, []);
});

test('empreinte changée → entrée mise à jour', () => {
  const ancien = { 'p/a': entree('a', '1', ANCIEN_COMMIT) };
  const { manifeste } = majManifeste(ancien, [programme('a', '2')], [reussite('a')], COMMIT);
  assert.deepEqual(manifeste['p/a'], entree('a', '2', COMMIT));
});

test('programme en échec → ancienne entrée gardée telle quelle et listée', () => {
  const ancien = { 'p/a': entree('a', '1', ANCIEN_COMMIT) };
  const rapport = [
    { ...reussite('a'), equal: false },
    { ...reussite('b'), generic: ['untranslatable_block: import os'] },
    { ...reussite('c'), output: '', error: 'normalization failed: SyntaxError' },
  ];
  const programmes = [programme('a', '2'), programme('b', '3'), programme('c', '4')];
  const { manifeste, echecs } = majManifeste(ancien, programmes, rapport, COMMIT);
  assert.deepEqual(manifeste, ancien);
  assert.deepEqual(
    echecs.map((e) => e.sample),
    ['p/a', 'p/b', 'p/c'],
  );
  assert.match(echecs[0].raison, /code régénéré différent/);
  assert.match(echecs[1].raison, /untranslatable_block: import os/);
  assert.match(echecs[2].raison, /SyntaxError/);
});

test('programme absent du rapport → échec listé', () => {
  const { manifeste, echecs } = majManifeste({}, [programme('a', '1')], [], COMMIT);
  assert.deepEqual(manifeste, {});
  assert.equal(echecs.length, 1);
  assert.equal(echecs[0].sample, 'p/a');
  assert.match(echecs[0].raison, /absent du rapport/);
});

test('entrée dont le sample n’est plus cité → retirée', () => {
  const ancien = {
    'p/a': entree('a', '1', COMMIT),
    'p/disparu': entree('disparu', '9', COMMIT),
  };
  const { manifeste, echecs } = majManifeste(
    ancien,
    [programme('a', '1')],
    [reussite('a')],
    COMMIT,
  );
  assert.deepEqual(Object.keys(manifeste), ['p/a']);
  assert.deepEqual(echecs, []);
});

test('clés triées : même sortie sur deux appels, quel que soit l’ordre', () => {
  const programmes = [programme('zeta', '1'), programme('alpha', '2'), programme('mu', '3')];
  const rapport = [reussite('mu'), reussite('zeta'), reussite('alpha')];
  const premier = majManifeste({}, programmes, rapport, COMMIT);
  const second = majManifeste(premier.manifeste, [...programmes].reverse(), rapport, COMMIT);
  assert.deepEqual(Object.keys(premier.manifeste), ['p/alpha', 'p/mu', 'p/zeta']);
  assert.equal(serialiserManifeste(second.manifeste), serialiserManifeste(premier.manifeste));
});

test('majManifeste : un programme équivalent est accepté', () => {
  const [a] = [{ sample: 'p/a', fichier: 'p__a', page: 'a.md', source: 'main.py', empreinte: 'e' }];
  const maj = (entree) =>
    majManifeste({}, [a], [{ input: 'p__a.py', generic: [], equal: false, ...entree }], 'c1')
      .echecs;
  assert.deepEqual(maj({ equivalent: true }), []);
  assert.equal(maj({ equivalent: false }).length, 1);
  assert.equal(maj({ equivalent: true, generic: ['x'] }).length, 1);
});

test('serialiserManifeste → JSON indenté de 2 espaces avec fin de ligne', () => {
  assert.equal(serialiserManifeste({}), '{}\n');
  assert.equal(
    serialiserManifeste({ 'b/x': { page: 'p', empreinte: 'e', interfaces: 'i' }, 'a/x': {} }),
    '{\n  "a/x": {},\n  "b/x": {\n    "page": "p",\n    "empreinte": "e",\n    "interfaces": "i"\n  }\n}\n',
  );
});

test('codeRegenere → code seul, sans l’en-tête du projet Vittascience', () => {
  const projet =
    '"""\nInterface: steami\nNom du projet: x\nDescription: \nToolbox: vittascience\nMode: blocks\n\n' +
    'Blocks: <xml xmlns="https://developers.google.com/blockly/xml"></xml>\n\nProjet généré.\n\n"""\n\n' +
    'from steami import Screen\nprint(1)\n';
  assert.equal(codeRegenere(projet), 'from steami import Screen\nprint(1)\n');
});

test('codeRegenere → erreur sans en-tête', () => {
  assert.throws(() => codeRegenere('print(1)\n'), /en-tête/);
});

test('programmesInchanges → même empreinte, même commit et fichiers présents', () => {
  const ancien = {
    'p/pareil': entree('pareil', '1', COMMIT),
    'p/modifie': entree('modifie', '1', COMMIT),
    'p/autre': entree('autre', '1', ANCIEN_COMMIT),
    'p/sansfichier': entree('sansfichier', '1', COMMIT),
  };
  const programmes = [
    programme('pareil', '1'),
    programme('modifie', '2'),
    programme('autre', '1'),
    programme('sansfichier', '1'),
    programme('nouveau', '1'),
  ];
  const presents = (fichier) => fichier !== 'p__sansfichier';
  assert.deepEqual([...programmesInchanges(ancien, programmes, COMMIT, presents)], ['p/pareil']);
});

test('programme inchangé → entrée gardée sans entrée dans le rapport, pas d’échec', () => {
  const ancien = { 'p/a': entree('a', '1', COMMIT) };
  const programmes = [programme('a', '1')];
  const inchanges = programmesInchanges(ancien, programmes, COMMIT, () => true);
  const { manifeste, echecs } = majManifeste(ancien, programmes, [], COMMIT, inchanges);
  assert.deepEqual(manifeste, ancien);
  assert.deepEqual(echecs, []);
});

// Extrait du SVG d'un bloc rendu par Blockly : les valeurs des entrées viennent
// avant les libellés dans le document, mais pas à l'écran.
const SVG_JAUGE = `<svg><style>.a>text{fill:#fff}</style><g class="blocklyBlockCanvas">
<g data-id="b1" transform="translate(13, 13)">
<g transform="translate(159, 8)"><g id="b5" transform="translate(13,6)"><text x="1.5" y="10">0</text></g></g>
<g transform="translate(299, 8)"><g transform="translate(11,6)"><text x="0" y="10">100</text></g></g>
<g transform="translate(8,14)"><text x="0" y="10">dessiner&#160;une jauge</text></g>
<g transform="translate(207,14)"><text x="0" y="10">de</text></g>
<g transform="translate(282,14)"><text x="0" y="10">à</text></g>
<g transform="translate(8,70)"><text x="0" y="10">l&#8217;écran &amp; co</text></g>
</g></g></svg>`;

test('texteDuSvg : textes dans l’ordre de lecture, entités décodées, espaces normalisés', () => {
  assert.equal(texteDuSvg(SVG_JAUGE), 'dessiner une jauge 0 de à 100 l’écran & co');
  assert.equal(
    texteDuSvg('<svg><text x="0" y="0">  actualiser\n l’écran </text></svg>'),
    'actualiser l’écran',
  );
  assert.equal(texteDuSvg('<svg><rect/></svg>'), '');
});

const bloc = (type, page = 'p.md') => ({ type, fichier: `bloc__${type}`, page });
const isole = (texte, interfaces, page = 'p.md') => ({ interfaces, texte, page });
const SVG = (texte) => `<svg><text x="0" y="0">${texte}</text></svg>`;

test('blocsIsolesInchanges : même commit et image présente', () => {
  const ancien = {
    a_x: isole('A', COMMIT),
    b_x: isole('B', ANCIEN_COMMIT),
    c_x: isole('C', COMMIT),
  };
  const blocs = [bloc('a_x'), bloc('b_x'), bloc('c_x'), bloc('d_x')];
  const inchanges = blocsIsolesInchanges(ancien, blocs, COMMIT, (f) => f !== 'bloc__c_x');
  assert.deepEqual([...inchanges], ['a_x']);
});

test('majBlocsIsoles : rendu → texte lu dans le SVG ; inchangé → texte gardé, page à jour', () => {
  const ancien = { a_x: isole('A', COMMIT, 'ancienne.md'), b_x: isole('B', ANCIEN_COMMIT) };
  const { manifeste, echecs } = majBlocsIsoles(
    ancien,
    [bloc('b_x'), bloc('a_x', 'nouvelle.md')],
    new Map([['b_x', { svg: SVG('bloc B') }]]),
    COMMIT,
    new Set(['a_x']),
  );
  assert.deepEqual(manifeste, {
    a_x: isole('A', COMMIT, 'nouvelle.md'),
    b_x: isole('bloc B', COMMIT),
  });
  assert.deepEqual(Object.keys(manifeste), ['a_x', 'b_x']);
  assert.deepEqual(echecs, []);
});

test('majBlocsIsoles : échec → ancienne entrée gardée, raison listée ; orphelin retiré', () => {
  const ancien = { a_x: isole('A', ANCIEN_COMMIT), orphelin: isole('O', COMMIT) };
  const { manifeste, echecs } = majBlocsIsoles(
    ancien,
    [bloc('a_x'), bloc('inconnu')],
    new Map([['inconnu', { raison: "type de bloc inconnu de l'éditeur" }]]),
    COMMIT,
  );
  assert.deepEqual(manifeste, { a_x: isole('A', ANCIEN_COMMIT) });
  assert.deepEqual(echecs, [
    { type: 'a_x', raison: 'rendu SVG impossible (rendre-blocs.mjs)' },
    { type: 'inconnu', raison: "type de bloc inconnu de l'éditeur" },
  ]);
});
