// Sharing then opening, with the format of an editor made up here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { comprimer, decomprimer, ErreurFormat } from './compression.mjs';
import { ouvrirCopies } from './copies.mjs';
import { creerPartage } from './operations.mjs';
import { lireCopie } from './ouverture.mjs';
import { ErreurService } from './service.mjs';

const format = {
  async compresser({ contenu }) {
    if (contenu.length > 100) throw new ErreurFormat('trop-grand');
    return comprimer(new TextEncoder().encode(JSON.stringify(contenu)));
  },
  async lire(octets) {
    const projet = JSON.parse(new TextDecoder().decode(await decomprimer(octets, 1000)));
    if (projet === 'autre') throw new ErreurFormat('illisible');
    return { projet };
  },
};

function montage() {
  const rangees = new Map();
  const client = {
    ranger: async (id, octets) => void rangees.set(id, octets),
    supprimer: async (id) => void rangees.delete(id),
    async lire(id) {
      if (!rangees.has(id)) throw new ErreurService('supprimee');
      return rangees.get(id);
    },
  };
  const base = new IDBFactory();
  return { client, partage: creerPartage({ client, format, ouvrir: () => ouvrirCopies(base) }) };
}

test('a project is shared, listed by its name, opened, then deleted', async () => {
  const { client, partage } = montage();
  const { copie, gardee } = await partage.creer({ id: 'p1', etiquette: 'Été', contenu: '🌡' });
  assert.equal(gardee, true);
  assert.deepEqual(await partage.toutes(), [copie]);
  assert.equal(copie.nom, 'Été');
  const ouvrir = () => lireCopie({ hash: `#p=${copie.slug}`, client, lire: format.lire });
  assert.deepEqual(await ouvrir(), { projet: '🌡' });
  await partage.supprimer(copie);
  assert.deepEqual(await partage.toutes(), []);
  assert.deepEqual(await ouvrir(), { erreur: 'supprimee', definitive: true });
});

test('what the format refuses is neither sent nor kept', async () => {
  const { partage } = montage();
  const grand = await partage.creer({ id: 'p1', contenu: 'x'.repeat(101) });
  assert.deepEqual(grand, { code: 'trop-grand', reprise: null });
  // It could not be opened again.
  assert.equal((await partage.creer({ id: 'p1', contenu: 'autre' })).code, 'echec');
  assert.deepEqual(await partage.toutes(), []);
});
