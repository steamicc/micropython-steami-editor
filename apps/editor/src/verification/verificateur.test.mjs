import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { creerVerificateur } from './verificateur.mjs';

// A worker as the page sees it; the test plays the engine.
class FauxWorker extends EventTarget {
  recus = [];
  termine = false;
  postMessage(message) {
    this.recus.push(message);
  }
  terminate() {
    this.termine = true;
  }
  envoyer(type, donnees = {}) {
    this.dispatchEvent(new MessageEvent('message', { data: { type, ...donnees } }));
  }
  get verifications() {
    return this.recus.filter((m) => m.type === 'verifier');
  }
}

function banc(options = {}) {
  const workers = [];
  const verificateur = creerVerificateur({
    creerWorker() {
      workers.push(new FauxWorker());
      return workers.at(-1);
    },
    base: 'http://site/simulateur/',
    ...options,
  });
  return { workers, verificateur };
}

const FAUTE = { cause: 'x', ligne: 1 };

describe('verificateur', () => {
  let verificateurs;
  const ouvrir = (options) => {
    const b = banc(options);
    verificateurs.push(b.verificateur);
    return b;
  };
  beforeEach(() => {
    verificateurs = [];
    mock.timers.enable({ apis: ['setTimeout'] });
  });
  afterEach(() => {
    verificateurs.forEach((v) => v.arreter());
    mock.timers.reset();
  });

  test('no worker before the first request, then one, prepared with base', () => {
    const { workers, verificateur } = ouvrir();
    assert.equal(workers.length, 0);
    verificateur.verifier('x', null);
    assert.equal(workers.length, 1);
    assert.deepEqual(workers[0].recus, [{ type: 'preparer', base: 'http://site/simulateur/' }]);
  });

  test('preparer() makes the worker, once, and not after echec', () => {
    const { workers, verificateur } = ouvrir();
    verificateur.preparer();
    verificateur.preparer();
    verificateur.verifier('x', null);
    assert.equal(workers.length, 1);
    workers[0].envoyer('echec');
    verificateur.preparer();
    assert.equal(workers.length, 1);
  });

  test('the answer arrives once the worker is ready', async () => {
    const { workers, verificateur } = ouvrir();
    const reponse = verificateur.verifier('x = (', 3);
    const [w] = workers;
    assert.equal(w.verifications.length, 0);
    w.envoyer('pret');
    assert.deepEqual(w.verifications, [
      {
        type: 'verifier',
        numero: w.verifications[0].numero,
        texte: 'x = (',
        curseur: 3,
        candidate: null,
      },
    ]);
    w.envoyer('reponse', { numero: w.verifications[0].numero, faute: FAUTE, enCours: true });
    assert.deepEqual(await reponse, { faute: FAUTE, enCours: true });
  });

  test('a null cursor is passed on', () => {
    const { workers, verificateur } = ouvrir();
    verificateur.verifier('x', null);
    workers[0].envoyer('pret');
    assert.equal(workers[0].verifications[0].curseur, null);
  });

  test('two requests in a row: the first gives null, only the latest is sent', async () => {
    const { workers, verificateur } = ouvrir();
    const premiere = verificateur.verifier('a', null);
    const seconde = verificateur.verifier('b', null);
    const [w] = workers;
    w.envoyer('pret');
    assert.equal(await premiere, null);
    assert.deepEqual(
      w.verifications.map((m) => m.texte),
      ['b'],
    );
    w.envoyer('reponse', { numero: w.verifications[0].numero, faute: null, enCours: false });
    assert.deepEqual(await seconde, { faute: null, enCours: false });
  });

  test('a request replaced in flight: one request at a time, the latest goes after the answer', async () => {
    const { workers, verificateur } = ouvrir();
    const [premiere, w] = [verificateur.verifier('a', null), workers[0]];
    w.envoyer('pret');
    const seconde = verificateur.verifier('b', null);
    assert.equal(await premiere, null);
    assert.equal(w.verifications.length, 1);
    w.envoyer('reponse', { numero: w.verifications[0].numero, faute: FAUTE, enCours: false });
    assert.equal(w.verifications.length, 2);
    assert.equal(w.verifications[1].texte, 'b');
    w.envoyer('reponse', { numero: w.verifications[1].numero, faute: null, enCours: false });
    assert.deepEqual(await seconde, { faute: null, enCours: false });
  });

  test('echec gives null without exception, and no new worker by itself', async () => {
    const { workers, verificateur } = ouvrir();
    const attente = verificateur.verifier('a', null);
    workers[0].envoyer('echec', { message: 'HTTP 404' });
    assert.equal(await attente, null);
    assert.equal(workers[0].termine, true);
    assert.equal(await verificateur.verifier('b', null), null);
    assert.equal(workers.length, 1);
  });

  test('reessayer() makes a new worker after echec, and the check works with it', async () => {
    const { workers, verificateur } = ouvrir();
    verificateur.verifier('a', null);
    workers[0].envoyer('echec');
    verificateur.reessayer();
    assert.equal(workers.length, 2);
    const reponse = verificateur.verifier('b', null);
    workers[1].envoyer('pret');
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await reponse, { faute: null, enCours: false });
  });

  test('reessayer() does nothing while a worker is alive', () => {
    const { workers, verificateur } = ouvrir();
    verificateur.verifier('a', null);
    verificateur.reessayer();
    workers[0].envoyer('pret');
    verificateur.reessayer();
    assert.equal(workers.length, 1);
  });

  test('a worker that breaks (error event) counts as echec', async () => {
    const { workers, verificateur } = ouvrir();
    const attente = verificateur.verifier('a', null);
    workers[0].dispatchEvent(new Event('error'));
    assert.equal(await attente, null);
    assert.equal(workers[0].termine, true);
    verificateur.reessayer();
    assert.equal(workers.length, 2);
  });

  test('a creerWorker that throws gives null, and reessayer() tries again', async () => {
    let essais = 0;
    const verificateur = creerVerificateur({
      creerWorker() {
        essais++;
        throw new Error('no Worker');
      },
      base: 'b',
    });
    assert.equal(await verificateur.verifier('a', null), null);
    verificateur.reessayer();
    assert.equal(essais, 2);
  });

  test('no answer after delaiMs: worker stopped, request null, the next one with a new worker', async () => {
    const { workers, verificateur } = ouvrir({ delaiMs: 5000 });
    const attente = verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    mock.timers.tick(4999);
    assert.equal(workers[0].termine, false);
    mock.timers.tick(1);
    assert.equal(await attente, null);
    assert.equal(workers[0].termine, true);
    const suite = verificateur.verifier('b', null);
    assert.equal(workers.length, 2);
    workers[1].envoyer('pret');
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await suite, { faute: null, enCours: false });
  });

  test('the delay counts from pret, not from the creation of the worker', async () => {
    const { workers, verificateur } = ouvrir({ delaiMs: 5000 });
    const attente = verificateur.verifier('a', null);
    mock.timers.tick(60000); // a slow network
    assert.equal(workers[0].termine, false);
    workers[0].envoyer('pret');
    mock.timers.tick(4999);
    assert.equal(workers[0].termine, false);
    workers[0].envoyer('reponse', {
      numero: workers[0].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await attente, { faute: null, enCours: false });
    mock.timers.tick(60000); // answered: no timer is left
    assert.equal(workers[0].termine, false);
  });

  test('a stuck worker ends: the request in flight gives null, the newest goes to a new worker', async () => {
    const { workers, verificateur } = ouvrir({ delaiMs: 5000 });
    const premiere = verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    const seconde = verificateur.verifier('b', null);
    assert.equal(await premiere, null);
    mock.timers.tick(5000);
    assert.equal(workers[0].termine, true);
    assert.equal(workers.length, 2);
    assert.deepEqual(workers[1].recus, [{ type: 'preparer', base: 'http://site/simulateur/' }]);
    workers[1].envoyer('pret');
    assert.deepEqual(
      workers[1].verifications.map((m) => m.texte),
      ['b'],
    );
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: FAUTE,
      enCours: false,
    });
    assert.deepEqual(await seconde, { faute: FAUTE, enCours: false });
  });

  test('no loop: a request is sent once, so a second stuck worker gives it null', async () => {
    const { workers, verificateur } = ouvrir({ delaiMs: 5000 });
    verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    const seconde = verificateur.verifier('b', null);
    mock.timers.tick(5000);
    workers[1].envoyer('pret');
    mock.timers.tick(5000);
    assert.equal(await seconde, null);
    assert.equal(workers[1].termine, true);
    assert.equal(workers.length, 2);
  });

  test('casse: the request in flight gives null, the worker ends, the newest goes to a new worker', async () => {
    const { workers, verificateur } = ouvrir();
    const premiere = verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    const seconde = verificateur.verifier('b', null);
    workers[0].envoyer('casse', { numero: workers[0].verifications[0].numero });
    assert.equal(await premiere, null);
    assert.equal(workers[0].termine, true);
    workers[1].envoyer('pret');
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await seconde, { faute: null, enCours: false });
  });

  test('casse is not an echec: the next request makes a new worker and waits for pret', async () => {
    const { workers, verificateur } = ouvrir();
    const attente = verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    workers[0].envoyer('casse', { numero: workers[0].verifications[0].numero });
    assert.equal(await attente, null);
    assert.equal(workers.length, 1);
    const suite = verificateur.verifier('b', null);
    assert.equal(workers.length, 2);
    assert.equal(workers[1].verifications.length, 0);
    workers[1].envoyer('pret');
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await suite, { faute: null, enCours: false });
  });

  test('an old timer never ends a healthy worker (after arreter, after echec, after a delay)', async () => {
    for (const fin of ['arreter', 'echec', 'delai']) {
      const { workers, verificateur } = ouvrir({ delaiMs: 5000 });
      const ancienne = verificateur.verifier('a', null);
      workers[0].envoyer('pret'); // the timer of 'a' runs out at 5000
      mock.timers.tick(1000);
      if (fin === 'arreter') verificateur.arreter();
      if (fin === 'echec') workers[0].envoyer('echec');
      if (fin === 'delai') mock.timers.tick(4000);
      assert.equal(await ancienne, null);
      if (fin === 'echec') verificateur.reessayer();
      const suite = verificateur.verifier('b', null);
      const w = workers.at(-1);
      assert.notEqual(w, workers[0]);
      w.envoyer('pret'); // its own timer runs out at 5000 more
      mock.timers.tick(fin === 'delai' ? 4999 : 4000); // past the old timer
      assert.equal(w.termine, false, fin);
      w.envoyer('reponse', { numero: w.verifications[0].numero, faute: null, enCours: false });
      assert.deepEqual(await suite, { faute: null, enCours: false }, fin);
    }
  });

  test('a late message of an old worker is ignored: reponse, echec, error, casse', async () => {
    const { workers, verificateur } = ouvrir({ delaiMs: 100 });
    verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    mock.timers.tick(100);
    const suite = verificateur.verifier('b', null);
    workers[1].envoyer('pret');
    workers[0].envoyer('reponse', { numero: 1, faute: FAUTE, enCours: true });
    workers[0].envoyer('echec');
    workers[0].envoyer('casse', { numero: 2 });
    workers[0].dispatchEvent(new Event('error'));
    workers[0].dispatchEvent(new Event('messageerror'));
    assert.equal(workers[1].termine, false);
    assert.equal(workers.length, 2);
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await suite, { faute: null, enCours: false });
  });

  test('arreter() ends the worker, answers null, and leaves no timer', async () => {
    const { workers, verificateur } = ouvrir();
    const attente = verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    verificateur.arreter();
    assert.equal(workers[0].termine, true);
    assert.equal(await attente, null);
    mock.timers.tick(60000);
    assert.equal(workers.length, 1);
  });

  test('one worker at most: many requests never make a second one', () => {
    const { workers, verificateur } = ouvrir();
    for (let i = 0; i < 50; i++) verificateur.verifier(`x${i}`, i);
    workers[0].envoyer('pret');
    assert.equal(workers.length, 1);
    assert.equal(workers[0].verifications.length, 1);
  });

  test('a messageerror counts as echec', async () => {
    const { workers, verificateur } = ouvrir();
    const attente = verificateur.verifier('a', null);
    workers[0].dispatchEvent(new Event('messageerror'));
    assert.equal(await attente, null);
    assert.equal(workers[0].termine, true);
    assert.equal(await verificateur.verifier('b', null), null);
    assert.equal(workers.length, 1);
  });

  test('the default delay is 5000 ms', () => {
    const { workers, verificateur } = ouvrir({});
    verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    mock.timers.tick(4999);
    assert.equal(workers[0].termine, false);
    mock.timers.tick(1);
    assert.equal(workers[0].termine, true);
  });

  test('reessayer() does nothing after a delay ran out', async () => {
    const { workers, verificateur } = ouvrir({ delaiMs: 100 });
    const attente = verificateur.verifier('a', null);
    workers[0].envoyer('pret');
    mock.timers.tick(100);
    assert.equal(await attente, null);
    verificateur.reessayer();
    assert.equal(workers.length, 1);
  });

  test('a request after arreter() makes a new worker', async () => {
    const { workers, verificateur } = ouvrir();
    verificateur.verifier('a', null);
    verificateur.arreter();
    const suite = verificateur.verifier('b', null);
    assert.equal(workers.length, 2);
    workers[1].envoyer('pret');
    workers[1].envoyer('reponse', {
      numero: workers[1].verifications[0].numero,
      faute: null,
      enCours: false,
    });
    assert.deepEqual(await suite, { faute: null, enCours: false });
  });
});
