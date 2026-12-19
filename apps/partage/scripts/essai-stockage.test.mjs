import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { essayerStockage } from './essai-stockage.mjs';
import { creerStockageMemoire } from '../src/stockageMemoire.mjs';

// The memory store, plus the erasure that only the script needs.
function monter(modifier = () => {}) {
  const effaces = new Set();
  const crees = new Set();
  const stockage = creerStockageMemoire();
  const { creer } = stockage;
  stockage.creer = async (id, ...reste) => {
    crees.add(id);
    return creer(id, ...reste);
  };
  modifier(stockage);
  const effacer = async (id) => effaces.add(id);
  const lancer = (options) => essayerStockage({ stockage, effacer, attente: 5, ...options });
  const oublies = () => [...crees].filter((id) => !effaces.has(id));
  return { lancer, crees, oublies };
}

test('the memory store respects the contract, and every object is erased', async () => {
  const { lancer, crees, oublies } = monter();
  assert.deepEqual(await lancer(), []);
  assert.ok(crees.size > 0);
  assert.deepEqual(oublies(), []);
});

test('a store that ignores a condition is reported', async () => {
  const sansIfNoneMatch = monter((s) => {
    const { creer } = s;
    s.creer = async (...args) => {
      await creer(...args);
      return true;
    };
  });
  assert.match((await sansIfNoneMatch.lancer()).join('\n'), /doublon/);
  const sansIfMatch = monter((s) => {
    const { remplacer } = s;
    // Last write wins: tried again with the current ETag until it passes.
    s.remplacer = async (id, octets, meta) => {
      for (;;) {
        const objet = await s.lire(id);
        if (!objet) return false;
        if (await remplacer(id, octets, meta, objet.etag)) return true;
      }
    };
  });
  const manques = (await sansIfMatch.lancer()).join('\n');
  assert.match(manques, /concurrentes/);
  assert.match(manques, /suppression/);
});

test('a store that keeps the date, or lists too little, is reported', async () => {
  const dateFigee = monter((s) => {
    const { lire } = s;
    s.lire = async (id) => {
      const objet = await lire(id);
      return objet && { ...objet, date: 0 };
    };
  });
  assert.match((await dateFigee.lancer()).join('\n'), /date/);
  const unePage = monter((s) => {
    const { lister } = s;
    s.lister = async function* () {
      for await (const objet of lister()) {
        yield objet;
        return;
      }
    };
  });
  assert.match((await unePage.lancer()).join('\n'), /liste/);
});

test('objects are erased even when the store fails in the middle', async () => {
  const { lancer, oublies } = monter((s) => {
    s.remplacer = async () => {
      throw new Error('panne');
    };
  });
  assert.match((await lancer()).join('\n'), /panne/);
  assert.deepEqual(oublies(), []);
});

test('an object that cannot be erased is reported', async () => {
  const { lancer } = monter();
  const effacer = async () => {
    throw new Error('refus');
  };
  assert.match((await lancer({ effacer })).join('\n'), /effacement/);
});

// Like S3: the ETag is the MD5 of the content, so rewriting the same bytes
// leaves it unchanged. `atomique: false`: the check and the write are apart.
function creerStockageMd5({ atomique }) {
  const objets = new Map();
  const ecrire = (id, octets, meta) => {
    const etag = createHash('md5').update(octets).digest('hex');
    objets.set(id, { octets: Uint8Array.from(octets), meta, etag, date: Date.now() });
    return true;
  };
  return {
    creer: async (id, octets, meta) => !objets.has(id) && ecrire(id, octets, meta),
    lire: async (id) => objets.get(id) ?? null,
    async remplacer(id, octets, meta, etag) {
      if (objets.get(id)?.etag !== etag) return false;
      if (!atomique) await new Promise(setImmediate);
      return ecrire(id, octets, meta);
    },
    async *lister() {
      for (const [id, { octets, date }] of objets) yield { id, taille: octets.length, date };
    },
  };
}

test('ETags made from the content: an atomic store fits, another does not', async () => {
  const effacer = async () => {};
  const lancer = (atomique) =>
    essayerStockage({ stockage: creerStockageMd5({ atomique }), effacer, attente: 5 });
  assert.deepEqual(await lancer(true), []);
  assert.match((await lancer(false)).join('\n'), /réécritures concurrentes/);
});
