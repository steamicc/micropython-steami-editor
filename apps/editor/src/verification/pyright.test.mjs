import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerWorker, lireTypes, ouvrirBanc } from './bancPyright.mjs';
import { creerPyright } from './pyright.mjs';

const banc = ouvrirBanc();
after(() => banc.arreter());

const seul = (contenu) => ({ nom: 'main.py', contenu, fichiers: [] });
const avec = (contenu, mesure) => ({
  nom: 'main.py',
  contenu,
  fichiers: [
    { nom: 'main.py', contenu: 'old = text' },
    { nom: 'mesure.py', contenu: mesure },
    { nom: 'data.csv', contenu: '1;2' },
  ],
});
const codes = (erreurs) => erreurs.map(({ code, valeurs }) => [code, ...valeurs]);

test('a name that nothing gives, at its place after an accent and an emoji', async () => {
  const contenu = "x = 'é😀'; pritn(x)\n";
  const [erreur, ...autres] = await banc.analyser(seul(contenu));
  assert.deepEqual(autres, []);
  const { code, valeurs, regle, de, a } = erreur;
  assert.deepEqual([code, valeurs], ['symbolIsUndefined', ['pritn']]);
  assert.equal(regle, 'reportUndefinedVariable');
  assert.equal(contenu.slice(de, a), 'pritn');
});

test('a syntax error has no rule; the places are right with Windows line endings', async () => {
  const contenu = "x = 1\r\nprint('a'\r\n";
  const [erreur] = await banc.analyser(seul(contenu));
  assert.deepEqual([erreur.code, erreur.regle], ['expectedCloseParen', null]);
  assert.equal(contenu.slice(erreur.de, erreur.a), '(');
});

test('the board and MicroPython', async () => {
  const texte =
    'from steami import Led\nimport time\nfrom bme280 import BME280\n' +
    'Led().onn()\ntime.slep(1)\nBME280().any_name()\n';
  assert.deepEqual(
    (await banc.analyser(seul(texte))).map((e) => [e.code, e.valeurs[0], e.regle]),
    [
      ['memberAccess', 'onn', 'reportAttributeAccessIssue'],
      ['moduleUnknownMember', 'slep', 'reportAttributeAccessIssue'],
    ],
  );
});

test('the other files of the project: changed, those of another project, taken away', async () => {
  const texte = 'import mesure\nmesure.lir()\n';
  const inconnu = [['moduleUnknownMember', 'lir', 'mesure']];
  assert.deepEqual(codes(await banc.analyser(avec(texte, 'def lire(): pass\n'))), inconnu);
  assert.deepEqual(codes(await banc.analyser(avec(texte, 'def lir(): pass\n'))), []);
  assert.deepEqual(codes(await banc.analyser(avec(texte, 'x = 1\n'))), inconnu);
  // Without its file, nobody knows the module.
  assert.deepEqual(codes(await banc.analyser(seul(texte))), []);
});

test('a file of the project cannot take the names of Python away', async () => {
  const fichiers = [{ nom: '__builtins__.py', contenu: 'x = 1\n' }];
  assert.deepEqual(await banc.analyser({ ...seul('print(len([]))\n'), fichiers }), []);
});

test('only the latest request is answered', async () => {
  const [une, deux, trois] = await Promise.all(
    ['aa()\n', 'bb()\n', 'cc()\n'].map((texte) => banc.analyser(seul(texte))),
  );
  assert.deepEqual([une, deux], [null, null]);
  assert.deepEqual(codes(trois), [['symbolIsUndefined', 'cc']]);
});

// ---- Failures, with workers that do as they are told.

// muets: how many pairs of workers never answer; those after are the real ones.
function essai({ muets = 0, types = lireTypes, ...options } = {}) {
  const faits = [];
  let restants = muets;
  const client = creerPyright({
    lireTypes: types,
    delaiMs: 100,
    creerWorker() {
      const muet = restants > 0;
      restants -= muet;
      const worker = muet
        ? { postMessage() {}, addEventListener() {}, terminate() {} }
        : creerWorker();
      const { terminate } = worker;
      const fait = { arrete: false };
      worker.terminate = () => {
        fait.arrete = true;
        return terminate();
      };
      faits.push(fait);
      return worker;
    },
    ...options,
  });
  after(() => client.arreter());
  return { client, faits };
}

test('while it loads: no answer after the delay, then told when it is ready', async () => {
  let pret;
  const annonce = new Promise((resolve) => (pret = resolve));
  let ouvrir;
  const types = new Promise((resolve) => (ouvrir = resolve));
  const { client } = essai({ types: () => types, surPret: pret, delaiMs: 800 });
  assert.equal(await client.analyser(seul('pritn(1)\n')), null);
  ouvrir(await lireTypes());
  await annonce;
  assert.equal((await client.analyser(seul('pritn(1)\n')))?.length, 1);
});

test('types that do not come: no answer, then another try', async () => {
  let essais = 0;
  const types = async () => {
    essais += 1;
    if (essais === 1) throw new Error('offline');
    return lireTypes();
  };
  const { client } = essai({ types, delaiMs: 5000 });
  assert.equal(await client.analyser(seul('pritn(1)\n')), null);
  assert.equal(await client.analyser(seul('pritn(1)\n')), null);
  assert.equal(essais, 1);
  client.reessayer();
  assert.equal((await client.analyser(seul('pritn(1)\n')))?.length, 1);
});

test('a checker that never gets ready is given up, and its worker ended', async () => {
  const { client, faits } = essai({ muets: 9, delaiMs: 20, delaiChargementMs: 60 });
  assert.equal(await client.analyser(seul('x\n')), null);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(faits, [{ arrete: true }]);
  assert.equal(await client.analyser(seul('x\n')), null);
  assert.equal(faits.length, 1);
});

// A checker that gets ready, then answers when it is told to.
function docile() {
  const recus = [];
  let faits = 0;
  const creer = () => {
    faits += 1;
    let ecoute;
    return {
      addEventListener: (type, fn) => type === 'message' && (ecoute = fn),
      postMessage({ id, method }) {
        if (id === undefined) return;
        const repondre = (result) => ecoute({ data: { jsonrpc: '2.0', id, result } });
        if (method === 'initialize') queueMicrotask(() => repondre({}));
        else if (recus.push(repondre) && recus.length === 1) queueMicrotask(() => repondre({}));
      },
      terminate: () => recus.splice(0),
    };
  };
  return { creer, recus, faits: () => faits };
}

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('too slow: a new one, which says when it is ready; twice running: ended for good', async () => {
  const { creer, faits } = docile();
  let prets = 0;
  const client = creerPyright({
    creerWorker: creer,
    lireTypes: async () => ({}),
    delaiMs: 20,
    surPret: () => (prets += 1),
  });
  assert.equal(await client.analyser(seul('a\n')), null);
  await attendre(10);
  assert.deepEqual([faits(), prets], [2, 1]);
  assert.equal(await client.analyser(seul('b\n')), null);
  assert.equal(await client.analyser(seul('c\n')), null);
  client.reessayer();
  assert.equal(await client.analyser(seul('d\n')), null);
  assert.equal(faits(), 2);
});

test('a long text that takes long says nothing of the computer', async () => {
  const { creer, faits } = docile();
  const client = creerPyright({ creerWorker: creer, lireTypes: async () => ({}), delaiMs: 20 });
  const long = seul('x = 1\n'.repeat(5000));
  for (let i = 0; i < 3; i += 1) assert.equal(await client.analyser(long), null);
  await attendre(10);
  // Asked once: a text as long would only take the place of the others.
  assert.equal(faits(), 2);
  client.arreter();
});
