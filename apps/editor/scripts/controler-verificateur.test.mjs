import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fausseApi } from '../src/reference/fausseApi.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { inattendus, juger, mesurer } from './controler-verificateur.mjs';

const api = completerApi(fausseApi());
const JUSTE = { nom: 'main.py', contenu: 'x = 1\nprint(x)\n', fichiers: [] };
const MARQUE = 'if x‹›\n    pass\n';
const corpus = {
  api,
  types: { '/a.pyi': 'x: int\n' },
  justes: [JUSTE],
  exterieurs: [{ ...JUSTE, chemin: 'depot/a.py' }],
  cas: [[MARQUE, 'deuxPoints', null]],
  fautes: [{ fichier: 'main.py', contenu: 'pritn(1)\n', fichiers: [], de: 0, mis: 'pritn' }],
  raisons: [],
};
const adaptateur = (analyser, options) => ({
  demarrer: () => ({ preparer: async () => {}, analyser: async (d) => analyser(d), arreter() {} }),
  poids: 1000,
  ...options,
});
const FAUTE = { sorte: 'nom', nom: 'pritn', de: 0, a: 5 };
const X = { sorte: 'nom', nom: 'x', de: 0, a: 1 };
const bon = ({ contenu }) => {
  if (contenu.startsWith('if')) return [{ sorte: 'deuxPoints', de: 4, a: 4 }];
  return contenu.includes('pritn') ? [FAUTE] : [];
};
const BON = adaptateur(bon);
const manquees = (mesure, reference) =>
  juger(mesure, reference)
    .filter(({ tenue }) => !tenue)
    .map(({ cle }) => cle);
const manqueesPar = async (a, avec = corpus) =>
  manquees(await mesurer(a, avec), await mesurer(BON, avec));

test('a good one', async () => {
  assert.deepEqual(await manqueesPar(BON), []);
});

test('one that says nothing: the mistakes are not seen', async () => {
  const muet = adaptateur(() => []);
  assert.deepEqual(await manqueesPar(muet), ['ecriture', 'explications', 'fautes']);
});

test('one that does not answer, or does not start: no program is right, and it says why', async () => {
  const sansReponse = ['justes', 'exterieurs', 'ecriture', 'explications', 'fautes'];
  assert.deepEqual(await manqueesPar(adaptateur(() => null)), sansReponse);
  const raisons = [{ depot: 'depot', fichiers: 'a', raison: 'known' }];
  const muet = await mesurer(
    adaptateur(() => null),
    { ...corpus, raisons },
  );
  assert.deepEqual(muet.exterieurs.fautifs, ['depot/a.py: no answer']);
  const casse = {
    poids: 1,
    demarrer() {
      throw new Error('Worker is not defined');
    },
  };
  assert.deepEqual((await mesurer(casse, corpus)).pannes, ['Worker is not defined']);
  const refuse = adaptateur(() => {
    throw new Error('too deep');
  });
  assert.deepEqual((await mesurer(refuse, corpus)).pannes, ['too deep']);
});

test('one that reports correct programs, as a name or as a mistake of writing', async () => {
  const bavard = adaptateur((d) => [...bon(d), X]);
  assert.deepEqual((await manqueesPar(bavard)).slice(0, 2), ['justes', 'exterieurs']);
  const tatillon = adaptateur((d) => [...bon(d), { sorte: 'autre', de: 0, a: 1 }]);
  assert.ok((await manqueesPar(tatillon)).includes('justes'));
});

test('a mistake of writing, or a name, found at a wrong place', async () => {
  const ailleurs = adaptateur((d) => bon(d).map((c) => ({ ...c, de: c.de + 1, a: c.a + 1 })));
  assert.ok((await manqueesPar(ailleurs)).includes('fautes'));
  const autre = { ...corpus.fautes[0], contenu: 'pritn(1)\nfoo\n' };
  const foo = adaptateur((d) => (d.contenu.includes('foo') ? [{ ...FAUTE, nom: 'foo' }] : bon(d)));
  const suivant = adaptateur((d) =>
    d.contenu.includes('foo') ? [{ ...FAUTE, de: 9, a: 14 }] : bon(d),
  );
  for (const a of [foo, suivant])
    assert.equal((await mesurer(a, { ...corpus, fautes: [autre] })).fautes.vues, 0);
  const { ecriture } = await mesurer(
    adaptateur(() => [{ sorte: 'autre', de: 0, a: 1 }]),
    corpus,
  );
  assert.deepEqual([ecriture.vues, ecriture.bien], [1, 0]);
  assert.deepEqual(ecriture.fautifs, [`${JSON.stringify(MARQUE)}: nothing`]);
});

test('the types weigh too', async () => {
  assert.ok((await mesurer(BON, corpus)).poids > 1000);
});

test('a file with a known reason: only the names already reported', async () => {
  const raisons = [
    { depot: 'depot', fichiers: '^a\\.py$', raison: 'known' },
    { depot: 'depot', fichiers: '^b\\.py$', noms: ['x'], raison: 'a mistake of its author' },
  ];
  const lire = (chemin, analyser) =>
    mesurer(adaptateur(analyser), {
      ...corpus,
      raisons,
      exterieurs: [{ ...JUSTE, chemin, contenu: 'x\npritn\n' }],
    });
  const x = () => [X];
  const deux = () => [X, { sorte: 'nom', nom: 'pritn', de: 2, a: 7 }];
  const comptes = async (chemin, analyser, reference) => {
    const mesure = await lire(chemin, analyser);
    return [mesure.exterieurs.excuses, inattendus(mesure, await lire(chemin, reference))];
  };
  assert.deepEqual(await comptes('depot/a.py', x, deux), [1, []]);
  assert.deepEqual(await comptes('depot/a.py', deux, x), [1, ['depot/a.py: pritn']]);
  assert.deepEqual(await comptes('depot/b.py', x, () => []), [1, []]);
  assert.deepEqual(await comptes('depot/b.py', deux, () => []), [1, ['depot/b.py: pritn']]);
  assert.deepEqual(await comptes('depot/c.py', x, x), [0, ['depot/c.py: x']]);
  assert.deepEqual(await comptes('autre/a.py', x, x), [0, ['autre/a.py: x']]);
});

// Around each limit.
const MESURE = {
  justes: { lus: 10, fautifs: [] },
  exterieurs: { lus: 10, excuses: 0, fautifs: [], douteux: {} },
  ecriture: { total: 100, vues: 100, bien: 100, fautifs: [] },
  fautes: { total: 200, vues: 100 },
  poids: 1_000_000,
  mediane: 10,
  lente: 2000,
};
for (const [cle, change] of [
  [null, {}],
  [null, { ecriture: { ...MESURE.ecriture, bien: 95 } }],
  ['explications', { ecriture: { ...MESURE.ecriture, bien: 94 } }],
  ['ecriture', { ecriture: { ...MESURE.ecriture, vues: 99 } }],
  [null, { fautes: { total: 200, vues: 95 } }],
  ['fautes', { fautes: { total: 200, vues: 94 } }],
  ['poids', { poids: 1_000_001 }],
  ['poids', { poids: null }],
  ['duree', { lente: 2001 }],
])
  test(`the limits: ${cle ?? 'held'} ${JSON.stringify(change)}`, () => {
    assert.deepEqual(manquees({ ...MESURE, ...change }, MESURE), cle ? [cle] : []);
  });

test('nothing to measure: not held; no program of others: not judged', () => {
  const vide = { ...MESURE, fautes: { total: 0, vues: 0 } };
  assert.deepEqual(manquees(vide, vide), ['fautes']);
  const sansReseau = { ...MESURE, exterieurs: { ...MESURE.exterieurs, lus: 0 } };
  assert.ok(!juger(sansReseau, sansReseau).some(({ cle }) => cle === 'exterieurs'));
});

test('a slow one is seen', async () => {
  const lent = adaptateur(async (d) => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return bon(d);
  });
  const { lente, mediane } = await mesurer(lent, corpus);
  assert.ok(lente >= 50 && mediane >= 50, `${lente} ${mediane}`);
});

test('--adaptateur without a module: refused', async () => {
  const script = fileURLToPath(new URL('./controler-verificateur.mjs', import.meta.url));
  const code = await new Promise((resolve) =>
    execFile(process.execPath, [script, '--adaptateur'], (erreur) => resolve(erreur?.code ?? 0)),
  );
  assert.equal(code, 2);
});
