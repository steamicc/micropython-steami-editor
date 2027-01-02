import test from 'node:test';
import assert from 'node:assert/strict';
import { creerCopies, empreinteDuJeton } from './copies.mjs';
import { surveiller } from './service.mjs';
import { creerStockageMemoire } from './stockageMemoire.mjs';
import { ErreurStockage } from './stockageS3.mjs';

const JOUR = 24 * 60 * 60 * 1000;
const ID = 'a'.repeat(32);
const octets = Uint8Array.from([1, 2, 3, 4]);

function monter() {
  const horloge = { t: Date.UTC(2026, 11, 19) };
  const maintenant = () => horloge.t;
  const stockage = creerStockageMemoire({ maintenant });
  const copies = creerCopies({ stockage, maintenant });
  return { horloge, stockage, copies };
}

const jeton = 'jeton-secret';
const empreinte = empreinteDuJeton(jeton);

test('creation: 201, then the same fingerprint gives 200 without rewriting', async () => {
  const { copies, stockage } = monter();
  assert.deepEqual(await copies.ranger(ID, octets, empreinte), { code: 201 });
  const avant = await stockage.lire(ID);
  assert.deepEqual(await copies.ranger(ID, octets, empreinte), { code: 200 });
  assert.equal((await stockage.lire(ID)).etag, avant.etag);
});

test('another fingerprint on a taken number gives 409 and keeps the copy', async () => {
  const { copies } = monter();
  await copies.ranger(ID, octets, empreinte);
  assert.deepEqual(await copies.ranger(ID, Uint8Array.from([9]), empreinteDuJeton('autre')), {
    code: 409,
  });
  assert.deepEqual(await copies.lire(ID), { code: 200, octets });
});

test('deleted: GET and PUT give 410, even with the right fingerprint', async () => {
  const { copies } = monter();
  await copies.ranger(ID, octets, empreinte);
  assert.deepEqual(await copies.supprimer(ID, jeton), { code: 204 });
  assert.deepEqual(await copies.lire(ID), { code: 410 });
  assert.deepEqual(await copies.ranger(ID, octets, empreinte), { code: 410 });
  assert.deepEqual(await copies.supprimer(ID, jeton), { code: 410 });
});

test('the deletion mark keeps neither the fingerprint nor a byte of content', async () => {
  const { copies, stockage } = monter();
  await copies.ranger(ID, octets, empreinte);
  await copies.supprimer(ID, jeton);
  const marque = await stockage.lire(ID);
  assert.deepEqual(marque.meta, { etat: 'supprimee' });
  assert.equal(marque.octets.length, 0);
});

test('delete: wrong token 403, unknown number 404', async () => {
  const { copies } = monter();
  await copies.ranger(ID, octets, empreinte);
  assert.deepEqual(await copies.supprimer(ID, 'mauvais'), { code: 403 });
  assert.deepEqual(await copies.lire(ID), { code: 200, octets });
  assert.deepEqual(await copies.supprimer('b'.repeat(32), jeton), { code: 404 });
});

test('expired number not yet erased: GET 404, PUT 409 whatever the fingerprint', async () => {
  const { copies, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  horloge.t += 396 * JOUR;
  assert.deepEqual(await copies.lire(ID), { code: 404 });
  assert.deepEqual(await copies.ranger(ID, octets, empreinte), { code: 409 });
  assert.deepEqual(await copies.ranger(ID, octets, empreinteDuJeton('x')), { code: 409 });
});

test('a number erased between creer and lire gives 503', async () => {
  const stockage = {
    creer: async () => false,
    lire: async () => null,
  };
  const copies = creerCopies({ stockage });
  assert.deepEqual(await copies.ranger(ID, octets, empreinte), { code: 503 });
});

test('lease: no rewrite at 30 days, rewrite at 31, still readable at 395', async () => {
  const { copies, stockage, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  const etag0 = (await stockage.lire(ID)).etag;
  horloge.t += 30 * JOUR;
  assert.equal((await copies.lire(ID)).code, 200);
  assert.equal((await stockage.lire(ID)).etag, etag0);
  horloge.t += 1 * JOUR;
  assert.deepEqual(await copies.lire(ID), { code: 200, octets });
  const renouvelee = await stockage.lire(ID);
  assert.notEqual(renouvelee.etag, etag0);
  assert.equal(renouvelee.date, horloge.t);
  assert.deepEqual(renouvelee.meta, { etat: 'copie', empreinte });
  horloge.t += 395 * JOUR;
  assert.equal((await copies.lire(ID)).code, 200);
  horloge.t += 396 * JOUR;
  assert.equal((await copies.lire(ID)).code, 404);
});

test('at 396 days without reading: 404', async () => {
  const { copies, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  horloge.t += 396 * JOUR;
  assert.deepEqual(await copies.lire(ID), { code: 404 });
});

test('a failing or refused renewal still returns the copy', async () => {
  for (const remplacer of [
    async () => {
      throw new Error('store down');
    },
    async () => false,
  ]) {
    const { stockage, horloge } = monter();
    const copies = creerCopies({
      stockage: { ...stockage, remplacer },
      maintenant: () => horloge.t,
    });
    await stockage.creer(ID, octets, { etat: 'copie', empreinte });
    horloge.t += 40 * JOUR;
    assert.deepEqual(await copies.lire(ID), { code: 200, octets });
  }
});

test('a deletion mark is never renewed', async () => {
  const { copies, stockage, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  await copies.supprimer(ID, jeton);
  const etag = (await stockage.lire(ID)).etag;
  horloge.t += 100 * JOUR;
  assert.equal((await copies.lire(ID)).code, 410);
  assert.equal((await stockage.lire(ID)).etag, etag);
});

test('two simultaneous reads of an old copy both get it', async () => {
  const { copies, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  horloge.t += 40 * JOUR;
  const [a, b] = await Promise.all([copies.lire(ID), copies.lire(ID)]);
  assert.deepEqual(a, { code: 200, octets });
  assert.deepEqual(b, { code: 200, octets });
});

test('a deletion during a read: the reader gets the copy, it does not come back', async () => {
  const { copies, stockage, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  horloge.t += 40 * JOUR;
  // Delete right after the reader has read, before its renewal is written.
  const remplacerReel = stockage.remplacer;
  let supprime = false;
  const gele = {
    ...stockage,
    async remplacer(...args) {
      if (!supprime) {
        supprime = true;
        assert.deepEqual(await copies.supprimer(ID, jeton), { code: 204 });
      }
      return remplacerReel(...args);
    },
  };
  const lecteur = creerCopies({ stockage: gele, maintenant: () => horloge.t });
  assert.deepEqual(await lecteur.lire(ID), { code: 200, octets });
  assert.deepEqual(await copies.lire(ID), { code: 410 });
});

test('a deletion wins against a concurrent renewal', async () => {
  const { copies, stockage, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  horloge.t += 40 * JOUR;
  const [lecture, suppression] = await Promise.all([copies.lire(ID), copies.supprimer(ID, jeton)]);
  assert.equal(lecture.code, 200);
  assert.equal(suppression.code, 204);
  assert.equal((await stockage.lire(ID)).meta.etat, 'supprimee');
});

test('a deletion gives up with 503 when the copy keeps changing', async () => {
  const { stockage } = monter();
  await stockage.creer(ID, octets, { etat: 'copie', empreinte });
  const copies = creerCopies({ stockage: { ...stockage, remplacer: async () => false } });
  assert.deepEqual(await copies.supprimer(ID, jeton), { code: 503 });
});

test('exactly 395 days without renewal: still readable; 395 days + 1 ms: 404', async () => {
  const { copies, horloge } = monter();
  await copies.ranger(ID, octets, empreinte);
  const debut = horloge.t;
  horloge.t = debut + 395 * JOUR;
  assert.deepEqual(await copies.lire(ID), { code: 200, octets });
  const { copies: c2, horloge: h2 } = monter();
  await c2.ranger(ID, octets, empreinte);
  h2.t += 395 * JOUR + 1;
  assert.deepEqual(await c2.lire(ID), { code: 404 });
});

test('a slow renewal: the copy is given after the delay, with what is still running', async () => {
  const { stockage, horloge } = monter();
  await stockage.creer(ID, octets, { etat: 'copie', empreinte });
  horloge.t += 40 * JOUR;
  const lignes = [];
  let echouer;
  const lent = { ...stockage, remplacer: () => new Promise((_, refuser) => (echouer = refuser)) };
  const copies = creerCopies({
    stockage: surveiller(lent, (ligne) => lignes.push(ligne)),
    maintenant: () => horloge.t,
    attenteRenouvellement: 20,
  });
  const debut = performance.now();
  const { enCours, ...reponse } = await copies.lire(ID);
  assert.ok(performance.now() - debut >= 15);
  assert.deepEqual(reponse, { code: 200, octets });
  let finie = false;
  enCours.then(() => (finie = true));
  await new Promise(setImmediate);
  assert.equal(finie, false);
  assert.deepEqual(lignes, []);
  // The late failure: logged once, without the number, and not a rejection (an
  // unhandled one would fail this test).
  echouer(new ErreurStockage('remplacer', 503));
  await enCours;
  await new Promise(setImmediate);
  assert.deepEqual(lignes, ['stockage en panne : remplacer, 503']);
});

test('a deletion during a suspended creation writes a deletion mark and blocks publication', async () => {
  const { stockage, horloge } = monter();
  const creerReel = stockage.creer;
  let libererPut;
  let putSuspendu;
  const attente = new Promise((r) => (putSuspendu = r));
  const suspendu = {
    ...stockage,
    async creer(id, bytes, meta) {
      if (meta.etat === 'copie') {
        putSuspendu();
        await new Promise((r) => (libererPut = r));
      }
      return creerReel(id, bytes, meta);
    },
  };
  const copies = creerCopies({ stockage: suspendu, maintenant: () => horloge.t });

  const envoi = copies.ranger(ID, octets, empreinte);
  await attente;
  // Wrong token is still refused with 403 while the creation is in flight.
  assert.deepEqual(await copies.supprimer(ID, 'mauvais'), { code: 403 });
  // Valid token arbitrates cancellation atomically via a deletion mark.
  assert.deepEqual(await copies.supprimer(ID, jeton), { code: 204 });
  libererPut();
  assert.deepEqual(await envoi, { code: 410 });
  assert.deepEqual(await copies.lire(ID), { code: 410 });
});

test('if a suspended store write finishes after DELETE marked cancellation, ranger tombstones it', async () => {
  const { stockage, horloge } = monter();
  const creerReel = stockage.creer;
  let libererPut;
  let putSuspendu;
  const attente = new Promise((r) => (putSuspendu = r));
  let simulerRefusDelete = true;
  const course = {
    ...stockage,
    async creer(id, bytes, meta) {
      if (meta.etat === 'copie') {
        putSuspendu();
        await new Promise((r) => (libererPut = r));
        return creerReel(id, bytes, meta);
      }
      if (simulerRefusDelete) {
        simulerRefusDelete = false;
        return false;
      }
      return creerReel(id, bytes, meta);
    },
  };
  const copies = creerCopies({ stockage: course, maintenant: () => horloge.t });

  const envoi = copies.ranger(ID, octets, empreinte);
  await attente;
  // Even if the first tombstone write lost a race, DELETE retries and writes the mark,
  // or ranger itself replaces its own write when annulee is set.
  const suppr = copies.supprimer(ID, jeton);
  libererPut();
  assert.equal((await envoi).code, 410);
  assert.ok([204, 410].includes((await suppr).code));
  assert.deepEqual(await copies.lire(ID), { code: 410 });
});
