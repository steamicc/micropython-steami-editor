import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerMoteurDeVerification } from './moteurDeVerification.mjs';

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seul = (contenu) => ({ nom: 'main.py', contenu, fichiers: [] });
const TYPES = { '/a.pyi': 'class A:\n    def monter(self): ...\nseuil: int\n' };

// An adapter that does as it is told. repond(demande): its answer, or a promise.
function essai({ repond = () => [], preparer = async () => {}, ...options } = {}) {
  const faits = []; // one for each start: { recus, arrete, panne }
  const moteur = creerMoteurDeVerification({
    lireTypes: async () => TYPES,
    delaiMs: 20,
    demarrer({ surPanne }) {
      const fait = { recus: [], arrete: false, panne: surPanne };
      faits.push(fait);
      return {
        preparer,
        async analyser(demande) {
          fait.recus.push(demande.contenu);
          return repond(demande);
        },
        arreter: () => (fait.arrete = true),
      };
    },
    ...options,
  });
  after(() => moteur.arreter());
  return { moteur, faits };
}
const jamais = () => new Promise(() => {});

test('the findings of the adapter, and whether some type has the name', async () => {
  const constats = ['monter', 'seuil', 'onn'].map((nom) => ({ sorte: 'membre', nom, de: 0, a: 1 }));
  const { moteur } = essai({ repond: () => constats });
  assert.deepEqual(
    (await moteur.analyser(seul('x\n'))).map(({ nom, existe }) => [nom, existe]),
    [
      ['monter', true],
      ['seuil', true],
      ['onn', false],
    ],
  );
});

test('an adapter that refuses to say: null', async () => {
  const { moteur, faits } = essai({ repond: () => null });
  assert.equal(await moteur.analyser(seul('x\n')), null);
  assert.equal(faits.length, 1);
});

test('an adapter that fails on a text: null at once, and it goes on', async () => {
  const { moteur, faits } = essai({
    delaiMs: 5000,
    repond: ({ contenu }) => (contenu === 'nul' ? [null] : Promise.reject(new Error(contenu))),
  });
  for (const texte of ['a', 'nul', 'b']) assert.equal(await moteur.analyser(seul(texte)), null);
  assert.equal(faits.length, 1);
});

test('only the latest request is answered', async () => {
  const { moteur, faits } = essai();
  const [une, deux, trois] = await Promise.all(
    ['a', 'b', 'c'].map((texte) => moteur.analyser(seul(texte))),
  );
  assert.deepEqual([une, deux, trois], [null, null, []]);
  assert.deepEqual(faits[0].recus, ['c']);
});

test('while it loads: no answer after the delay, then told when it is ready', async () => {
  let ouvrir;
  const types = new Promise((resolve) => (ouvrir = resolve));
  let pret;
  const annonce = new Promise((resolve) => (pret = resolve));
  const { moteur } = essai({ lireTypes: () => types, surPret: pret });
  assert.equal(await moteur.analyser(seul('x\n')), null);
  ouvrir(TYPES);
  await annonce;
  assert.deepEqual(await moteur.analyser(seul('x\n')), []);
});

test('types that do not come: no answer, then another try', async () => {
  let essais = 0;
  const { moteur } = essai({
    async lireTypes() {
      essais += 1;
      if (essais === 1) throw new Error('offline');
      return TYPES;
    },
  });
  assert.equal(await moteur.analyser(seul('x\n')), null);
  assert.equal(await moteur.analyser(seul('x\n')), null);
  assert.equal(essais, 1);
  moteur.reessayer();
  assert.deepEqual(await moteur.analyser(seul('x\n')), []);
});

test('one that never gets ready is given up, and ended', async () => {
  const { moteur, faits } = essai({ preparer: jamais, delaiChargementMs: 40 });
  assert.equal(await moteur.analyser(seul('x\n')), null);
  await attendre(60);
  assert.deepEqual([faits.length, faits[0].arrete], [1, true]);
  assert.equal(await moteur.analyser(seul('x\n')), null);
  assert.equal(faits.length, 1);
});

test('too slow: a new one, which says when it is ready; twice running: ended for good', async () => {
  let prets = 0;
  const { moteur, faits } = essai({ repond: jamais, surPret: () => (prets += 1) });
  assert.equal(await moteur.analyser(seul('a')), null);
  await attendre(10);
  assert.deepEqual([faits.length, prets], [2, 1]);
  assert.equal(await moteur.analyser(seul('b')), null);
  assert.equal(await moteur.analyser(seul('c')), null);
  moteur.reessayer();
  assert.equal(await moteur.analyser(seul('d')), null);
  assert.equal(faits.length, 2);
});

test('one that breaks: the request gives null, and a new one starts', async () => {
  let casse = true;
  const { moteur, faits } = essai({ repond: () => (casse ? jamais() : []), delaiMs: 1000 });
  const reponse = moteur.analyser(seul('a'));
  await attendre(5);
  casse = false;
  faits[0].panne();
  assert.equal(await reponse, null);
  assert.deepEqual(await moteur.analyser(seul('b')), []);
  assert.equal(faits.length, 2);
});

test('a long text that takes long says nothing of the computer', async () => {
  const { moteur, faits } = essai({ repond: jamais });
  const long = seul('x = 1\n'.repeat(5000));
  for (let i = 0; i < 3; i += 1) assert.equal(await moteur.analyser(long), null);
  await attendre(10);
  // Asked once: a text as long would only take the place of the others.
  assert.equal(faits.length, 2);
});
