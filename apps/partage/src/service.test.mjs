import test from 'node:test';
import assert from 'node:assert/strict';
import { compterChaqueJour, ouvrirCreations, surveiller } from './service.mjs';
import { creerLimites } from './limites.mjs';
import { creerStockageMemoire } from './stockageMemoire.mjs';
import { ErreurStockage } from './stockageS3.mjs';

const ID = '0123456789abcdef0123456789abcdef';

test('surveiller: one line per failure with the operation and the status only', async () => {
  const lignes = [];
  const panne = async (id) => {
    throw new Error(`no copies/${id}`);
  };
  const stockage = surveiller(
    {
      creer: panne,
      lire: async () => {
        throw new ErreurStockage('lire', 503);
      },
      remplacer: panne,
      async *lister() {
        yield { id: ID, taille: 1, date: 0 };
        throw new Error(`no copies/${ID}`);
      },
    },
    (ligne) => lignes.push(ligne),
  );
  const sansNumero = (erreur) => erreur instanceof ErreurStockage && !erreur.message.includes(ID);
  await assert.rejects(stockage.creer(ID), sansNumero);
  await assert.rejects(stockage.lire(ID), sansNumero);
  await assert.rejects(stockage.remplacer(ID), sansNumero);
  await assert.rejects(async () => {
    for await (const objet of stockage.lister()) assert.equal(objet.id, ID);
  }, sansNumero);
  assert.deepEqual(lignes, [
    'stockage en panne : creer, erreur',
    'stockage en panne : lire, 503',
    'stockage en panne : remplacer, erreur',
    'stockage en panne : lister, erreur',
  ]);
});

test('surveiller: passes the answers of the store through, silently', async () => {
  const lignes = [];
  const stockage = surveiller(creerStockageMemoire(), (ligne) => lignes.push(ligne));
  assert.equal(await stockage.creer(ID, Uint8Array.of(1), { etat: 'copie' }), true);
  const { etag } = await stockage.lire(ID);
  assert.equal(await stockage.remplacer(ID, Uint8Array.of(2), { etat: 'copie' }, etag), true);
  const ids = [];
  for await (const { id } of stockage.lister()) ids.push(id);
  assert.deepEqual(ids, [ID]);
  assert.deepEqual(lignes, []);
});

test('ouvrirCreations: tries again until the store can be listed', async () => {
  let essais = 0;
  const limites = creerLimites();
  const stockage = {
    async *lister() {
      essais += 1;
      yield* [];
      if (essais < 3) throw new Error('panne');
    },
  };
  const { signal } = new AbortController();
  await ouvrirCreations({ limites, stockage, signal, delai: 1 });
  assert.equal(essais, 3);
  assert.equal(limites.pret(), true);
});

test('ouvrirCreations: stops waiting when the service stops', async () => {
  const limites = creerLimites();
  const arret = new AbortController();
  const stockage = {
    async *lister() {
      setImmediate(() => arret.abort());
      yield* [];
      throw new Error('panne');
    },
  };
  await ouvrirCreations({ limites, stockage, signal: arret.signal, delai: 60000 });
  assert.equal(limites.pret(), false);
});

test('ouvrirCreations: a count in progress stops with the service', async () => {
  const limites = creerLimites();
  const arret = new AbortController();
  let rendus = 0;
  const stockage = {
    async *lister() {
      while (rendus < 1000) {
        rendus += 1;
        if (rendus === 3) arret.abort();
        yield { id: ID, taille: 1, date: 0 };
      }
    },
  };
  await ouvrirCreations({ limites, stockage, signal: arret.signal });
  assert.equal(rendus, 3);
  assert.equal(limites.pret(), false);
});

test('compterChaqueJour: counts again after each period, a failure is tried again', async () => {
  const limites = creerLimites();
  const arret = new AbortController();
  let listes = 0;
  const stockage = {
    async *lister() {
      listes += 1;
      yield* [];
      if (listes === 2) throw new Error('panne');
      if (listes === 4) arret.abort();
    },
  };
  // Not kept alive by its timers (unref'ed): this one holds the test open.
  const garde = setTimeout(() => {}, 5000);
  await compterChaqueJour({ limites, stockage, signal: arret.signal, delai: 1, periode: 1 });
  clearTimeout(garde);
  assert.equal(listes, 4);
  assert.equal(limites.pret(), true);
});

test('compterChaqueJour: the wait for the next day ends with the service', async () => {
  const limites = creerLimites();
  const arret = new AbortController();
  const fin = compterChaqueJour({
    limites,
    stockage: creerStockageMemoire(),
    signal: arret.signal,
  });
  await limites.prochainCompte();
  await new Promise(setImmediate);
  arret.abort();
  await fin;
  assert.equal(limites.pret(), true);
});
