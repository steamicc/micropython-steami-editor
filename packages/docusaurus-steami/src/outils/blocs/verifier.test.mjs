// Contrôle des produits des blocs dans le build.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { controlerSite, verifier, verifierBlocsIsoles } from './verifier.mjs';

const COMMIT = 'a'.repeat(40);
const programmes = [
  {
    sample: 'carte/version',
    fichier: 'carte__version',
    page: 'blocs/carte.md',
    source: 'main.py',
    code: 'print(1)',
    empreinte: 'e1',
  },
];
const entree = {
  page: 'blocs/carte.md',
  source: 'main.py',
  empreinte: 'e1',
  interfaces: COMMIT,
};
const tousPresents = () => true;

test('tout concorde → aucune erreur', () => {
  assert.deepEqual(verifier(programmes, { 'carte/version': entree }, COMMIT, tousPresents), []);
});

test('aucun sample cité → aucune erreur', () => {
  assert.deepEqual(verifier([], {}, COMMIT, tousPresents), []);
});

test('sample sans entrée → lancer le workflow Blocs', () => {
  const erreurs = verifier(programmes, {}, COMMIT, tousPresents);
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], /carte\/version/);
  assert.match(erreurs[0], /lancer le workflow Blocs/);
});

test('empreinte différente → message avec le sample et la page', () => {
  const manifeste = { 'carte/version': { ...entree, empreinte: 'autre' } };
  const erreurs = verifier(programmes, manifeste, COMMIT, tousPresents);
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], /carte\/version\/main\.py/);
  assert.match(erreurs[0], /blocs\/carte\.md/);
  assert.match(erreurs[0], /lancer le workflow Blocs/);
});

test('interfaces ≠ commit épinglé par le sample → lancer le workflow Blocs', () => {
  const manifeste = { 'carte/version': { ...entree, interfaces: 'b'.repeat(40) } };
  const erreurs = verifier(programmes, manifeste, COMMIT, tousPresents);
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], /interfaces/);
  assert.match(erreurs[0], /lancer le workflow Blocs/);
});

test('<page>__<exemple>.svg ou .py manquant → message nommant le fichier', () => {
  const erreurs = verifier(
    programmes,
    { 'carte/version': entree },
    COMMIT,
    (fichier, ext) => ext !== 'svg',
  );
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], /static\/blocs\/carte__version\.svg/);
  assert.match(erreurs[0], /lancer le workflow Blocs/);
  const deux = verifier(programmes, { 'carte/version': entree }, COMMIT, () => false);
  assert.equal(deux.length, 2);
});

test('entrée dont le sample n’est plus cité → ignorée', () => {
  assert.deepEqual(
    verifier([], { 'x/orphelin': entree }, COMMIT, () => false),
    [],
  );
});

// Site factice : un programme du sample et une page qui le cite, sans SVG publié.
// Le dossier des pages Blocs est dit par le package.json du site.
const PAQUET = JSON.stringify({ steami: { pagesBlocs: 'docs/blocs' } });
function creerSite(fichiers) {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'blocs-verifier-'));
  const tous = { 'package.json': PAQUET, ...fichiers };
  for (const [relatif, contenu] of Object.entries(tous)) {
    const absolu = path.join(site, relatif);
    fs.mkdirSync(path.dirname(absolu), { recursive: true });
    fs.writeFileSync(absolu, contenu);
  }
  return site;
}
const SAMPLE = '.external/micropython-steami-sample';

test('page qui cite un programme sans SVG publié → erreur claire', async () => {
  const site = creerSite({
    [`${SAMPLE}/interfaces.json`]: JSON.stringify({ commit: COMMIT }),
    [`${SAMPLE}/examples/kit-cyber/ch03-premier-programme/main.py`]: 'print(1)\n',
    'docs/blocs/ch03.md':
      '# Ch03\n\n<Blocs sample="kit-cyber/ch03-premier-programme" alt="Blocs" />\n',
  });
  try {
    const { erreurs } = await controlerSite(site);
    assert.equal(erreurs.length, 1);
    assert.match(erreurs[0], /kit-cyber\/ch03-premier-programme/);
    assert.match(erreurs[0], /blocs\/ch03\.md/);
    assert.match(erreurs[0], /absent du manifeste, lancer le workflow Blocs/);
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
});

test('aucune page ne cite <Blocs> → aucune erreur, même sans archive du sample', async () => {
  const site = creerSite({ 'docs/blocs/a.md': '# A\n' });
  try {
    const { programmes, blocs, erreurs } = await controlerSite(site);
    assert.deepEqual([programmes, blocs, erreurs], [[], [], []]);
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
});

const blocs = [{ type: 'display_steami_show', fichier: 'bloc__display_steami_show', page: 'p.md' }];
const isole = { interfaces: COMMIT, texte: 'actualiser l’écran', page: 'p.md' };

test('bloc isolé à jour → aucune erreur ; entrée orpheline ignorée', () => {
  assert.deepEqual(
    verifierBlocsIsoles(blocs, { display_steami_show: isole }, COMMIT, tousPresents),
    [],
  );
  assert.deepEqual(
    verifierBlocsIsoles([], { x_y: isole }, COMMIT, () => false),
    [],
  );
});

test('bloc isolé absent, d’un autre commit ou sans image → lancer le workflow Blocs', () => {
  const absent = verifierBlocsIsoles(blocs, {}, COMMIT, tousPresents);
  assert.equal(absent.length, 1);
  assert.match(absent[0], /<Bloc type="display_steami_show"> \(p\.md\).*blocs-isoles\.json/);
  const autre = { display_steami_show: { ...isole, interfaces: 'b'.repeat(40) } };
  const [erreur] = verifierBlocsIsoles(blocs, autre, COMMIT, tousPresents);
  assert.match(erreur, /interfaces b+ ≠ commit épinglé/);
  const [image] = verifierBlocsIsoles(blocs, { display_steami_show: isole }, COMMIT, () => false);
  assert.match(image, /static\/blocs\/bloc__display_steami_show\.svg manquant/);
  for (const e of [...absent, erreur, image]) assert.match(e, /lancer le workflow Blocs/);
});

test('page qui cite un bloc isolé absent du manifeste → erreur claire', async () => {
  const site = creerSite({
    [`${SAMPLE}/interfaces.json`]: JSON.stringify({ commit: COMMIT }),
    'docs/blocs/c02.md': '# C02\n\nLe bloc <Bloc type="display_steami_show" />.\n',
  });
  try {
    const { blocs, erreurs } = await controlerSite(site);
    assert.equal(blocs.length, 1);
    assert.equal(erreurs.length, 1);
    assert.match(erreurs[0], /<Bloc type="display_steami_show"> \(blocs\/c02\.md\)/);
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
});
