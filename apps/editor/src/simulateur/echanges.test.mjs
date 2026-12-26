// Each kind of exchange, alone, then with a real thread on the other side: what memoire.mjs
// declares relies on it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import * as SORTES from './echanges.mjs';

const { derniers, disposer, enCours, file, instantanes, messages, mot, nombres, octets } = SORTES;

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

// The counters close to the end of their 32 bits, as after a very long time.
function presqueAuBout(cote, nom, zones = ['ecrits', 'lus']) {
  for (const zone of zones) Atomics.store(cote.$vues[nom][zone], 0, 2 ** 31 - 2);
}

test('a queue refuses what does not fit, and goes round, even its counters', () => {
  const { page, moteur } = deuxCotes({ f: file({ places: 4, nombres: 2 }, { reveil: true }) });
  presqueAuBout(page, 'f');
  assert.equal(moteur.f.premier(), null);
  for (let tour = 0; tour < 5; tour++) {
    for (let i = 0; i < 4; i++) assert.equal(page.f.deposer([i, tour]), true);
    const avant = moteur.$signal.numero();
    assert.equal(page.f.deposer([9, 9]), false);
    assert.equal(moteur.$signal.numero(), avant, 'nothing to wake up for');
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(moteur.f.premier(), [i, tour]);
      assert.deepEqual(moteur.f.premier(), [i, tour], 'it stays until it is taken out');
      moteur.f.retirer();
    }
    assert.ok(moteur.f.vide());
  }
  page.f.deposer([1, 1]);
  moteur.f.vider();
  assert.equal(moteur.f.premier(), null);
  assert.throws(() => file({ places: 5, nombres: 1 }), /not a power of two/);
});

test('messages of any length: none is lost, those that do not fit are asked for', () => {
  const { page, moteur } = deuxCotes({ m: messages(16, { reveil: true }) });
  presqueAuBout(page, 'm');
  const envoyes = [
    [1],
    [],
    [2, 2, 2, 2, 2],
    [3, 3, 3],
    [4],
    [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
  ];
  for (const message of envoyes) page.m.deposer(Uint8Array.from(message));
  const recus = [];
  let tours = 0;
  for (let lus; (lus = moteur.m.lireTout()).length > 0; tours++) {
    recus.push(...lus.map((m) => [...m]));
    if (moteur.m.attendus()) page.m.deposerTout();
  }
  assert.deepEqual(recus, envoyes);
  assert.ok(tours > 1);
  assert.equal(moteur.m.attendus(), false);
});

test('messages not read are taken back by the side that writes', () => {
  const { page, moteur } = deuxCotes({ m: messages(16) });
  presqueAuBout(page, 'm');
  assert.equal(moteur.m.vide(), true);
  // The second one waits.
  page.m.deposer(new Uint8Array(10));
  page.m.deposer(new Uint8Array(11));
  assert.equal(moteur.m.vide(), false);
  page.m.annuler();
  assert.equal(moteur.m.vide(), true);
  assert.equal(moteur.m.attendus(), false);
  page.m.deposerTout();
  assert.deepEqual(moteur.m.lireTout(), []);
  page.m.deposer(Uint8Array.of(1));
  assert.deepEqual(moteur.m.lireTout(), [Uint8Array.of(1)]);
});

test('the last ones of a series: told once, then those that stay', () => {
  const { page, moteur } = deuxCotes({ d: derniers({ places: 4, nombres: 1 }) });
  assert.deepEqual(page.d.lire(), []);
  assert.equal(moteur.d.ecrire([1]), true);
  assert.equal(moteur.d.ecrire([2]), false, 'already told');
  assert.deepEqual(page.d.lire(), [[1], [2]]);
  assert.deepEqual(page.d.lire(), []);
  for (let i = 0; i < 10; i++) moteur.d.ecrire([i]);
  assert.deepEqual(page.d.lire(), [[7], [8], [9]], 'the oldest place may be half written');
});

// A thread that runs code on its side, e, until the test sets the word fini. declarations: text,
// since both threads declare the same exchanges.
async function autreFil(declarations, code) {
  const declarer = `({ ${Object.keys(SORTES).join(', ')} }) => (${declarations})`;
  const disposition = disposer((0, eval)(declarer)(SORTES));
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

// The test writes, the other thread reads and gives back what it read.
test('two threads: a queue and messages lose nothing, nor change their order', async () => {
  const { page, finir } = await autreFil(
    `{
      fini: mot('moteur'),
      f: file({ places: 8, nombres: 2 }, { reveil: true }),
      m: messages(256, { reveil: true }),
      place: mot('moteur'),
      total: mot('moteur'),
      faux: mot('moteur'),
    }`,
    `let [n, m] = [0, 0];
    while (e.fini.lire() === 0) {
      const vu = e.$signal.numero();
      for (let v; (v = e.f.premier()); e.f.retirer()) if (v[0] !== n || v[1] !== n++ / 2) e.faux.ecrire(1);
      for (const t of e.m.lireTout()) {
        if (t.length !== m % 100 || !t.every((o) => o === m % 256)) e.faux.ecrire(1);
        m += 1;
      }
      if (e.m.attendus()) e.place.ecrire(1);
      e.total.ecrire(n + m);
      e.$signal.attendre(vu, 5);
    }`,
  );
  const N = 3000;
  for (let i = 0; i < N; i++) page.m.deposer(new Uint8Array(i % 100).fill(i % 256));
  const limite = performance.now() + 8000;
  let deposes = 0;
  while (page.total.lire() < 2 * N && performance.now() < limite) {
    while (deposes < N && page.f.deposer([deposes, deposes / 2])) deposes += 1;
    if (page.place.echanger(0)) page.m.deposerTout();
  }
  const total = page.total.lire();
  await finir();
  assert.equal(total, 2 * N);
  assert.equal(page.faux.lire(), 0);
});

test('what is in progress: added bit by bit, read whole at any time, then forgotten', () => {
  const { page, moteur } = deuxCotes({ a: enCours({ taille: 4 }) });
  assert.deepEqual(page.a.lire(), { version: 0, avant: 0, octets: new Uint8Array(0) });
  assert.equal(moteur.a.ajouter([1, 2]), true);
  assert.equal(moteur.a.ajouter([3, 4, 5]), false);
  assert.equal(moteur.a.ajouter([3]), true);
  const lu = page.a.lire();
  assert.deepEqual([...lu.octets], [1, 2, 3]);
  moteur.a.oublier(7);
  const suite = page.a.lire();
  assert.deepEqual([suite.avant, suite.octets.length], [7, 0]);
  assert.notEqual(suite.version, lu.version);
  moteur.a.ajouter([9]);
  assert.deepEqual([...page.a.lire().octets], [9]);
  assert.deepEqual([...lu.octets], [1, 2, 3], 'a copy');
});

test('two threads: what is in progress is never mixed with what came before', async () => {
  const { page, finir } = await autreFil(
    `{ fini: mot('moteur'), a: enCours({ taille: 4096 }) }`,
    `for (let i = 1; e.fini.lire() === 0; i++) {
      e.a.oublier(i);
      for (let n = 0; n < 40; n++) e.a.ajouter(new Array(100).fill(i % 256));
    }`,
  );
  const fin = performance.now() + 500;
  let [lues, melees] = [0, 0];
  while (performance.now() < fin) {
    const lu = page.a.lire();
    if (!lu?.octets.length) continue;
    lues += 1;
    if (lu.octets.length % 100 || !lu.octets.every((v) => v === lu.avant % 256)) melees += 1;
  }
  await finir();
  assert.ok(lues > 0, 'read at least once');
  assert.equal(melees, 0);
});
