import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  PATIENCE_MS,
  TEXTES,
  creerAnnonce,
  garderVue,
  insecable,
  noteDe,
  peutInstaller,
  vueGardee,
} from './logique.mjs';

test('la phrase suit la carte, son programme et ses modules', () => {
  const note = (connectee, actif, nombre) => noteDe({ connectee, actif, nombre });
  assert.equal(note(false, null, 0), TEXTES.sansCarte);
  assert.equal(note(true, null, 0), TEXTES.recherche);
  assert.equal(note(true, false, 0), TEXTES.sansProgramme);
  assert.equal(note(true, true, 0), TEXTES.aucunModule);
  assert.equal(note(true, true, 3), null);
  assert.equal(note(true, false, 3), TEXTES.arrete);
  const muet = (reste) => noteDe({ connectee: true, actif: true, nombre: 3, muet: true, ...reste });
  assert.equal(muet(), TEXTES.muet);
  assert.equal(muet({ actif: false }), TEXTES.arrete);
  assert.equal(muet({ nombre: 0 }), TEXTES.aucunModule);
});

test('un hôte remplace les phrases qui ne vont pas chez lui', () => {
  const textes = { sansProgramme: 'Téléverser un croquis.' };
  const connectee = { connectee: true, nombre: 0 };
  assert.equal(noteDe({ ...connectee, actif: false }, textes), textes.sansProgramme);
  assert.equal(noteDe({ ...connectee, actif: null }, textes), TEXTES.recherche);
});

test('l’affichage des modules ne dépend pas de Docusaurus', async () => {
  const vus = new Set();
  const dossier = new URL('./', import.meta.url);
  async function suivre(nom) {
    if (vus.has(nom)) return;
    vus.add(nom);
    const source = await readFile(new URL(nom, dossier), 'utf8');
    for (const [, chemin] of source.matchAll(/from '([^']+)'/g)) {
      if (chemin.startsWith('./')) await suivre(chemin);
      else assert.match(chemin, /^(react|@steamicc\/board-connection\/.+)$/, `${nom} : ${chemin}`);
    }
  }
  await suivre('./Modules.jsx');
  assert.ok(vus.has('./Dessin.jsx') && vus.has('./styles.module.css'));
});

test('installer est proposé seulement quand aucun programme ne parle aux modules', () => {
  assert.equal(peutInstaller({ connectee: true, actif: false }), true);
  assert.equal(peutInstaller({ connectee: true, actif: null }), false);
  assert.equal(peutInstaller({ connectee: true, actif: true }), false);
  assert.equal(peutInstaller({ connectee: false, actif: false }), false);
});

test('un axe reste avec son nombre et son unité', () => {
  assert.equal(
    insecable('x 0,01 g, y -0,15 g, z -0,96 g'),
    'x\u00a00,01\u00a0g, y\u00a0-0,15\u00a0g, z\u00a0-0,96\u00a0g',
  );
  assert.equal(insecable('18,1 °C'), '18,1\u00a0°C');
});

test('la vue choisie revient, sinon les dessins', () => {
  const garde = new Map();
  const stockage = () => ({
    getItem: (cle) => garde.get(cle) ?? null,
    setItem: (cle, valeur) => garde.set(cle, valeur),
  });
  assert.equal(vueGardee(stockage), 'dessins');
  garderVue('courbes', stockage);
  assert.equal(vueGardee(stockage), 'courbes');
  garderVue('autre', stockage);
  assert.equal(vueGardee(stockage), 'dessins');
  const refuse = () => {
    throw new Error('SecurityError');
  };
  garderVue('courbes', refuse);
  assert.equal(vueGardee(refuse), 'dessins');
});

function annonceEssayee() {
  let attente = null;
  const dits = [];
  const annonce = creerAnnonce({
    dire: () => dits.push(annonce.actif),
    programmer: (fn, ms) => {
      assert.equal(ms, PATIENCE_MS);
      attente = fn;
      return 1;
    },
    annuler: () => {
      attente = null;
    },
  });
  return { annonce, dits, passer: () => attente?.() };
}

test('un programme qui démarre n’est pas annoncé absent', () => {
  const { annonce, dits, passer } = annonceEssayee();
  annonce.noter(false);
  assert.equal(annonce.actif, null);
  annonce.noter(true);
  passer();
  assert.deepEqual(dits, [true]);
});

test('sans programme, l’absence est dite après l’attente, puis un arrêt tout de suite', () => {
  const { annonce, dits, passer } = annonceEssayee();
  annonce.noter(false);
  passer();
  annonce.noter(true);
  annonce.noter(false);
  assert.deepEqual(dits, [false, true, false]);
});

test('une carte débranchée pendant l’attente ne laisse rien', () => {
  const { annonce, dits, passer } = annonceEssayee();
  annonce.noter(false);
  annonce.oublier();
  passer();
  assert.deepEqual(dits, []);
});
