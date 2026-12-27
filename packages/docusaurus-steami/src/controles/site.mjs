// Contrôles d'un site qui isole ses pages pour le simulateur, à lancer depuis sa racine, après le
// build pour le dernier :
// node node_modules/@steamicc/docusaurus-steami/src/controles/site.mjs
// (sans --test : le lanceur de tests de Node ne cherche pas dans node_modules)
//
// Le site règle ces contrôles dans son package.json, tout est facultatif :
// "steami": { "isolation": {
//   "dossiers": ["docs", "src"],          dossiers de sources à lire
//   "permis": ["https://…/"],             autres sites dont l'affichage reste permis
//   "conseil": "…",                       que faire d'un contenu refusé
//   "retrait": "le README",               où est décrit « Retirer l'isolation »
//   "fichier": "isolation"                 le fichier du paquet copié dans static/isolation.js :
//                                         isolation, isolation-retrait-1 ou isolation-retrait-2
// } }
//
// /isolation.js est le service worker qui isole les pages. Un navigateur qui l'a reçu le garde
// quand le fichier disparaît, et tout le site y reste isolé sans moyen de revenir en arrière. Ce
// fichier ne se supprime donc jamais : il se remplace par sa version de retrait.
//
// La partie sur build/ est ignorée si build/ manque, sauf avec EXIGER_BUILD=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { contenusRefusesDuSite } from './contenu-isolable.mjs';

const SITE = process.cwd();
const reglages = JSON.parse(fs.readFileSync(path.join(SITE, 'package.json'), 'utf-8')).steami ?? {};
const {
  dossiers = ['docs', 'src'],
  permis = [],
  conseil = 'Mettre le fichier sous static/.',
  retrait = 'le README',
  fichier = 'isolation',
} = reglages.isolation ?? {};

const SOURCE = path.join(SITE, 'static', 'isolation.js');
const BUILD = path.join(SITE, 'build');
const exigerBuild = process.env.EXIGER_BUILD === '1';
const sansBuild = !exigerBuild && !fs.existsSync(BUILD) && 'build/ absent : lancer npm run build';

const MESSAGE =
  'Ne pas supprimer ce fichier : les navigateurs qui ont reçu ce service worker le garderaient. ' +
  `Pour retirer l’isolation, suivre « Retirer l’isolation » dans ${retrait}.`;

function verifier(fichier) {
  assert.ok(fs.existsSync(fichier), `${path.relative(SITE, fichier)} manque. ${MESSAGE}`);
  // Un fichier vide ne remplacerait pas la version d'avant dans les pages ouvertes.
  assert.match(fs.readFileSync(fichier, 'utf-8'), /skipWaiting\(\)/, MESSAGE);
}

test(`${dossiers.join('/, ')}/ ne contiennent rien que bloque une page isolée`, () => {
  const trouves = contenusRefusesDuSite(SITE, { dossiers, permis });
  assert.deepEqual(
    trouves,
    [],
    `Contenu bloqué sur une page isolée. ${conseil}\n${trouves.join('\n')}`,
  );
});

test(`static/isolation.js existe, et c’est ${fichier}.js du paquet`, () => {
  assert.match(fichier, /^isolation(-retrait-[12])?$/, 'steami.isolation.fichier inconnu.');
  verifier(SOURCE);
  const paquet = fileURLToPath(new URL(`../service-worker/${fichier}.js`, import.meta.url));
  assert.equal(
    fs.readFileSync(SOURCE, 'utf-8'),
    fs.readFileSync(paquet, 'utf-8'),
    `Copier src/service-worker/${fichier}.js du paquet @steamicc/docusaurus-steami à la place de static/isolation.js.`,
  );
});

test('le site construit contient /isolation.js', { skip: sansBuild }, () => {
  verifier(path.join(BUILD, 'isolation.js'));
});
