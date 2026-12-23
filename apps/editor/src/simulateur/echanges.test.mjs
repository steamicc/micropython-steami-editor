// Each kind of exchange, alone, then with a real thread on the other side: what memoire.mjs
// declares relies on it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { disposer, instantanes, mot, nombres, octets } from './echanges.mjs';

const deuxCotes = (declarations) => {
  const disposition = disposer(declarations);
  const tampon = new SharedArrayBuffer(disposition.taille);
  return {
    disposition,
    page: disposition.ouvrir(tampon, { page: true }),
    moteur: disposition.ouvrir(tampon),
  };
};

test('a word and an array go from one side to the other, each in its place', () => {
  const { page, moteur } = deuxCotes({
    ...{ a: mot('session'), b: octets(3, 'session'), c: nombres(2, 'session') },
    d: mot('session'),
  });
  page.a.ecrire(7);
  page.b.poser([1, 2, 3]);
  page.c.poser([0.5], 1);
  page.d.lever(0b101);
  assert.equal(moteur.a.lire(), 7);
  assert.deepEqual([...moteur.b.vue], [1, 2, 3]);
  assert.deepEqual([...moteur.c.vue], [0, 0.5]);
  moteur.d.baisser(0b100);
  assert.equal(page.d.lire(), 1);
  assert.equal(moteur.a.echanger(0), 7);
  moteur.a.ajouter(2);
  assert.equal(page.a.lire(), 2);
});

test('the life of an exchange: what the next engine finds, what a program forgets', () => {
  const declarer = (vie) => ({
    [`mot_${vie}`]: mot(vie),
    [`octets_${vie}`]: octets(2, vie),
    [`image_${vie}`]: instantanes({ octets: 2 }, vie),
  });
  const { disposition, page, moteur } = deuxCotes({
    ...{ ...declarer('session'), ...declarer('programme'), ...declarer('moteur') },
  });
  const ecrire = (cote, vie) => {
    cote[`mot_${vie}`].ecrire(5);
    cote[`octets_${vie}`].poser([5, 5]);
    cote[`image_${vie}`].ecrire(0, (_, zone) => zone.fill(5));
  };
  const lire = (cote, vie) => [
    cote[`mot_${vie}`].lire(),
    cote[`octets_${vie}`].vue[1],
    cote[`image_${vie}`].zoneDe(0)[1][1],
  ];
  const vies = ['session', 'programme', 'moteur'];
  for (const vie of vies) ecrire(moteur, vie);

  const suivant = disposition.ouvrir(new SharedArrayBuffer(disposition.taille), { page: true });
  suivant.$reprendre(page);
  assert.deepEqual(
    vies.map((vie) => lire(suivant, vie)),
    [
      [5, 5, 5],
      [5, 5, 5],
      [0, 0, 0],
    ],
  );
  const programme = disposition.ouvrir(suivant.$tampon);
  programme.$commencer();
  assert.deepEqual(
    vies.map((vie) => lire(suivant, vie)),
    [
      [5, 5, 5],
      [0, 0, 0],
      [0, 0, 0],
    ],
  );
  assert.throws(() => disposer({ x: mot('toujours') }), /exchange x: unknown life toujours/);
});

test('only what the page writes in an exchange with reveil wakes up the engine', () => {
  const { page, moteur } = deuxCotes({
    ...{ avec: mot('session', { reveil: true }), sans: mot('session') },
    zone: nombres(1, 'session', { reveil: true }),
    photo: instantanes({ nombres: 1 }, 'session', { reveil: true }),
  });
  const reveille = (agir) => {
    const avant = moteur.$signal.numero();
    agir();
    return moteur.$signal.attendre(avant, 0) === 'not-equal';
  };
  assert.ok(!reveille(() => page.sans.ecrire(1)));
  assert.ok(!reveille(() => page.avec.lire()));
  assert.ok(!reveille(() => moteur.avec.ecrire(1)), 'the engine does not wake itself up');
  for (const agir of [
    () => page.avec.ecrire(1),
    () => page.avec.ajouter(1),
    () => page.avec.lever(1),
    () => page.avec.baisser(1),
    () => page.avec.echanger(1),
    () => page.zone.poser([1]),
    () => page.photo.ecrire(0, () => {}),
  ]) {
    assert.ok(reveille(agir), agir.toString());
  }
});

test('a snapshot is read once for each change, never while it is written', () => {
  const { page, moteur } = deuxCotes({
    photo: instantanes({ places: 2, nombres: 1, octets: 2 }, 'programme'),
  });
  assert.equal(page.photo.lire(1, 0), null);
  assert.ok(page.photo.vide(1));
  moteur.photo.ecrire(1, (ns, os) => {
    ns[0] = 1.5;
    os.set([1, 2]);
    assert.equal(page.photo.lire(1, 0), null, 'being written');
  });
  const { version, nombres: ns, octets: os } = page.photo.lire(1, 0);
  assert.deepEqual([...ns, ...os], [1.5, 1, 2]);
  assert.equal(page.photo.lire(1, version), null);
  assert.ok(page.photo.vide(0) && !page.photo.vide(1));
});

test('an engine stopped while it wrote leaves a snapshot that the next one can use', () => {
  const { disposition, page, moteur } = deuxCotes({
    photo: instantanes({ octets: 1 }, 'programme'),
  });
  assert.throws(() =>
    moteur.photo.ecrire(0, () => {
      throw new Error('stopped');
    }),
  );
  assert.equal(page.photo.lire(0, 0), null);
  const suivant = disposition.ouvrir(new SharedArrayBuffer(disposition.taille), { page: true });
  suivant.$reprendre(page);
  assert.ok(suivant.photo.lire(0, 0));
});

// A thread that runs code on its side, e, until the test sets the word fini. declarations: text,
// since both threads declare the same exchanges.
async function autreFil(declarations, code) {
  const declarer = `({ mot, nombres, octets, instantanes }) => (${declarations})`;
  const disposition = disposer((0, eval)(declarer)({ mot, nombres, octets, instantanes }));
  const tampon = new SharedArrayBuffer(disposition.taille);
  const source = `
    import { parentPort, workerData } from 'node:worker_threads';
    import * as sortes from ${JSON.stringify(new URL('./echanges.mjs', import.meta.url).href)};
    const e = sortes.disposer((${declarer})(sortes)).ouvrir(workerData);
    parentPort.postMessage('pret');
    ${code}
  `;
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(source)}`), {
    workerData: tampon,
  });
  const sorti = new Promise((resoudre) => worker.once('exit', resoudre));
  await new Promise((resoudre, rejeter) => worker.once('message', resoudre).once('error', rejeter));
  const page = disposition.ouvrir(tampon, { page: true });
  return {
    page,
    finir() {
      page.fini.ecrire(1);
      return sorti;
    },
  };
}

test('two threads: a snapshot is always whole', async () => {
  const { page, finir } = await autreFil(
    `{ fini: mot('moteur'), photo: instantanes({ nombres: 64, octets: 4096 }, 'moteur') }`,
    `for (let i = 0; e.fini.lire() === 0; i++) {
      e.photo.ecrire(0, (ns, os) => { ns.fill(i % 256); os.fill(i % 256); });
      if (i % 64 === 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1);
    }`,
  );
  const fin = performance.now() + 500;
  let [version, lues, dechirees] = [0, 0, 0];
  while (performance.now() < fin) {
    const lue = page.photo.lire(0, version);
    if (!lue) continue;
    version = lue.version;
    lues += 1;
    const [n] = lue.nombres;
    if (![...lue.nombres, ...lue.octets].every((v) => v === n)) dechirees += 1;
  }
  await finir();
  assert.ok(lues > 0, 'read at least once');
  assert.equal(dechirees, 0);
});
