// What the simulator takes from the rest of the editor. The demo of the wiki shows the simulated
// board alone: each file reached from here is downloaded by its readers.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Visitor, parseSync } from 'vite';

const SRC = new URL('../', import.meta.url);

const DEPARTS = [
  'simulateur.mjs',
  'CarteSimulee.jsx',
  'Reglages.jsx',
  'MessagesSimulateur.jsx',
  'moteur.worker.mjs',
].map((nom) => `simulateur/${nom}`);

// The page of the demo, which adds the text of a console and what an error means.
const DEMO = '../demo/main.jsx';

// The files out of src/simulateur/ that these may use. None of them leads to another one.
const PERMIS = [
  'analyseur/script.mjs',
  'bus/jacdac.mjs',
  'carte/garde.mjs',
  'carte/texteTape.mjs',
  'disposition/clavierOnglets.mjs',
  'projet/principal.mjs',
  'textes/simulateur.fr.mjs',
];
const PAQUETS = [
  '@steamicc/board-connection/bloc',
  '@steamicc/board-connection/jacdac-trames',
  '@steamicc/board-connection/traceback',
  'react',
];
const PERMIS_DEMO = [
  ...PERMIS,
  'carte/journalTexte.mjs',
  'commun.css',
  'erreurs/duSimulateur.mjs',
].sort();
const PAQUETS_DEMO = [
  '@fontsource/inter/latin-400.css',
  '@fontsource/inter/latin-600.css',
  '@steamicc/board-connection/bloc',
  '@steamicc/board-connection/courbes',
  '@steamicc/board-connection/erreurs',
  '@steamicc/board-connection/jacdac-trames',
  '@steamicc/board-connection/traceback',
  '@steamicc/docusaurus-steami/courbes',
  'react',
  'react-dom/client',
];

// Given by the editor (useSimulateur.js, PanneauSimulateur.jsx): the neighbours of the radio, with
// their extensions and the Jacdac modules of the page, and what reads a program.
const DONNES = [
  /^simulateur\/extensions\//,
  /^simulateur\/(?:(?:AppareilsVoisins|PanneauModules)\.jsx|(?:air|appareils|modulesExternes|voisinage|pair)\.mjs)$/,
  /^simulateur\/(?:lecture|capteursUtilises)\.mjs$/,
];

// What the modules of kit A (simulateur/kitA/) take from the extensions, described as they are.
const POUR_LE_KIT = [
  'simulateur/extensions/PanneauExtension.jsx',
  'simulateur/extensions/aiguille.mjs',
  'simulateur/extensions/branchements/jacdac.mjs',
  'simulateur/extensions/controle.mjs',
  'simulateur/extensions/harnais.jacdac.js',
  'simulateur/extensions/leds.mjs',
  'simulateur/extensions/panneau.mjs',
  'simulateur/modulesExternes.mjs',
];

const texteDe = (noeud) =>
  noeud?.type === 'TemplateLiteral' && noeud.expressions.length === 0
    ? noeud.quasis[0].value.cooked
    : noeud?.value;
const estAdresseDuModule = (noeud) =>
  noeud?.type === 'MemberExpression' &&
  noeud.object.type === 'MetaProperty' &&
  noeud.property.name === 'url';

// new URL('...', base).href: a file of public/, that is not built with the page (the engine).
const estServi = (noeud) =>
  noeud.type === 'MemberExpression' &&
  noeud.object.type === 'NewExpression' &&
  noeud.object.callee.name === 'URL' &&
  noeud.object.arguments[1]?.type === 'Identifier';

// What a file names: import, export from, import('...'), new URL('...', import.meta.url). Vite also
// builds what a computed address may name: such a link is refused, as nobody can follow it here.
function liensDe(chemin, source) {
  const { program, errors } = parseSync(chemin, source);
  assert.deepEqual(errors, [], chemin);
  const liens = [];
  const noter = (noeud) => {
    const lien = texteDe(noeud);
    assert.equal(typeof lien, 'string', `${chemin}: a computed address cannot be followed`);
    liens.push(lien);
  };
  const deSource = ({ source: noeud }) => noeud && noter(noeud);
  new Visitor({
    ImportDeclaration: deSource,
    ExportNamedDeclaration: deSource,
    ExportAllDeclaration: deSource,
    ImportExpression: ({ source: noeud }) => estServi(noeud) || noter(noeud),
    MemberExpression({ object, property }) {
      assert.ok(
        object.type !== 'MetaProperty' || !/^glob/.test(property.name),
        `${chemin}: import.meta.glob cannot be followed`,
      );
    },
    NewExpression({ callee, arguments: [adresse, base] }) {
      if (callee.name === 'URL' && estAdresseDuModule(base)) noter(adresse);
    },
  }).visit(program);
  return liens;
}

// { fichiers: Map file -> the one that leads to it, paquets }, the files from src/.
function suivre(departs) {
  const fichiers = new Map(departs.map((f) => [f, null]));
  const paquets = new Set();
  for (const fichier of fichiers.keys()) {
    if (!/\.(?:mjs|js|jsx)$/.test(fichier)) continue;
    const url = new URL(fichier, SRC);
    for (const lien of liensDe(fichier, readFileSync(url, 'utf8'))) {
      if (!lien.startsWith('.')) {
        paquets.add(lien);
        continue;
      }
      const cible = new URL(lien.replace(/\?.*$/, ''), url);
      assert.ok(existsSync(cible), `${fichier}: ${lien}`);
      const nom = relative(fileURLToPath(SRC), fileURLToPath(cible));
      if (!fichiers.has(nom)) fichiers.set(nom, fichier);
    }
  }
  return { fichiers, paquets };
}

test('the links of a file: static, on demand, worker, and through export', () => {
  const source = `
    import a, { b } from './a.mjs';
    import './b.css';
    export { c } from './c.mjs';
    export * from './d.mjs';
    export const e = () => import(\`./e.mjs\`);
    const f = () => new Worker(new URL('./f.mjs', import.meta.url), { type: 'module' });
    const g = import(new URL('g.mjs', base).href);
    // import './h.mjs';
    export const i = () => <p>import './i.mjs'</p>;
  `;
  assert.deepEqual(liensDe('x.jsx', source), [
    './a.mjs',
    './b.css',
    './c.mjs',
    './d.mjs',
    './e.mjs',
    './f.mjs',
  ]);
});

test('a link that cannot be followed is refused', () => {
  for (const source of [
    'const a = (nom) => import(`../reference/${nom}.mjs`);',
    "const a = (b) => import(b ? '../c.mjs' : '../d.mjs');",
    'const a = (nom) => new URL(`../${nom}.mjs`, import.meta.url);',
    "const a = import.meta.glob('../reference/*.mjs');",
  ])
    assert.throws(() => liensDe('x.mjs', source), /cannot be followed/, source);
});

// permis, paquets: what the departures may use out of src/simulateur/ and of demo/.
function verifierLiens(departs, permis, paquetsPermis) {
  const { fichiers, paquets } = suivre(departs);
  const dehors = [...fichiers].filter(([f]) => !/^(?:simulateur|\.\.\/demo)\//.test(f));
  const imprevus = dehors.filter(([f]) => !permis.includes(f)).map(([f, par]) => `${f} (${par})`);
  assert.deepEqual(imprevus, [], 'give it to the simulator, or write it in the list');
  assert.deepEqual(
    dehors.map(([f]) => f).sort(),
    permis,
    'a file of the list is not used any more',
  );
  assert.deepEqual([...paquets].sort(), paquetsPermis);
}

test('the simulator takes from the editor only the files of the list', () => {
  verifierLiens(DEPARTS, PERMIS, PAQUETS);
});

test('the page of the demo takes from the editor only the files of the list', () => {
  verifierLiens([DEMO], PERMIS_DEMO, PAQUETS_DEMO);
});

test('the neighbours and the reading of a program are given to the simulator', () => {
  const { fichiers } = suivre([...DEPARTS, DEMO]);
  const pris = [...fichiers].filter(([f]) => DONNES.some((d) => d.test(f)));
  const imprevus = pris.filter(([f]) => !POUR_LE_KIT.includes(f));
  assert.deepEqual(
    imprevus.map(([f, par]) => `${f} (${par})`),
    [],
  );
  assert.deepEqual(
    pris.map(([f]) => f).sort(),
    POUR_LE_KIT,
    'a file of the list is not used any more',
  );
});
