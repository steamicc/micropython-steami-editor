// Tests de la resynchronisation du DAPLink (resynchro.mjs), avec un faux transport.
// Lancer : npm run test:js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { resynchroniser } from './resynchro.mjs';

// Faux transport DAP.js : la file du DAPLink contient d'abord les réponses
// orphelines, puis, après chaque commande écrite, sa réponse (1er octet : le
// numéro de la commande).
class FauxTransport {
  constructor({ orphelines = [], muet = false, panneOuverture = null } = {}) {
    this.file = orphelines.map((id) => new DataView(new Uint8Array([id, 0]).buffer));
    this.muet = muet;
    this.panneOuverture = panneOuverture;
    this.ouvert = false;
    this.fermetures = 0;
    this.ecrits = [];
  }

  async open() {
    this.ouvert = true; // device.open() a réussi avant claimInterface
    if (this.panneOuverture) throw this.panneOuverture;
  }

  async write(donnees) {
    this.ecrits.push([...donnees]);
    if (!this.muet) this.file.push(new DataView(new Uint8Array([donnees[0], 0x02]).buffer));
  }

  read() {
    if (this.file.length) return Promise.resolve(this.file.shift());
    return new Promise(() => {}); // rien ne vient : la lecture USB reste en attente
  }

  async close() {
    this.fermetures += 1;
    this.ouvert = false;
  }
}

test('resynchroniser : file propre, aucune réponse jetée', async () => {
  const t = new FauxTransport();
  assert.deepEqual(await resynchroniser(t), { synchronisee: true, jetees: 0 });
  assert.deepEqual(t.ecrits, [[0x00, 0x04]]);
  assert.equal(t.fermetures, 1);
});

test('resynchroniser : jette la réponse orpheline d’une lecture série (0x83)', async () => {
  const t = new FauxTransport({ orphelines: [0x83] });
  assert.deepEqual(await resynchroniser(t), { synchronisee: true, jetees: 1 });
  assert.equal(t.file.length, 0);
  assert.equal(t.fermetures, 1);
});

test('resynchroniser : jette plusieurs réponses orphelines', async () => {
  const t = new FauxTransport({ orphelines: [0x83, 0x08, 0x11] });
  assert.deepEqual(await resynchroniser(t), { synchronisee: true, jetees: 3 });
  assert.equal(t.file.length, 0);
});

test('resynchroniser : au plus lecturesMax lectures, puis abandon', async () => {
  const t = new FauxTransport({ orphelines: [0x83, 0x83, 0x83] });
  assert.deepEqual(await resynchroniser(t, { lecturesMax: 2 }), { synchronisee: false, jetees: 2 });
  assert.equal(t.fermetures, 1);
});

test('resynchroniser : DAPLink muet, abandon après le délai sans bloquer', async () => {
  const t = new FauxTransport({ muet: true });
  assert.deepEqual(await resynchroniser(t, { delaiMs: 5 }), { synchronisee: false, jetees: 0 });
  assert.equal(t.fermetures, 1);
});

test('resynchroniser : l’erreur d’ouverture remonte, l’appareil est refermé', async () => {
  const erreur = Object.assign(new Error('Unable to claim interface.'), { name: 'NetworkError' });
  const t = new FauxTransport({ panneOuverture: erreur });
  await assert.rejects(resynchroniser(t), erreur);
  assert.equal(t.fermetures, 1, 'device.open() a réussi : il faut le refermer');
  assert.deepEqual(t.ecrits, []);
});

test('resynchroniser : une erreur de fermeture ne masque pas le résultat', async () => {
  const t = new FauxTransport();
  t.close = async () => {
    throw new Error('déjà fermé');
  };
  assert.deepEqual(await resynchroniser(t), { synchronisee: true, jetees: 0 });
});

test('resynchroniser : sans vider, la réponse en retard d’un DAP_Info précédent est prise pour la sienne', async () => {
  const t = new FauxTransport({ orphelines: [0x00] });
  assert.deepEqual(await resynchroniser(t, { delaiMs: 5 }), { synchronisee: true, jetees: 0 });
  assert.equal(t.file.length, 1, 'sa propre réponse reste dans la file');
});

test('resynchroniser : vider lit toute la file, réponse en retard d’un DAP_Info précédent comprise', async () => {
  const t = new FauxTransport({ orphelines: [0x83, 0x00] });
  assert.deepEqual(await resynchroniser(t, { delaiMs: 5, vider: true }), {
    synchronisee: true,
    jetees: 2,
  });
  assert.equal(t.file.length, 0);
  assert.equal(t.fermetures, 1);
});

test('resynchroniser : vider, DAPLink muet : non synchronisée', async () => {
  const t = new FauxTransport({ muet: true });
  assert.deepEqual(await resynchroniser(t, { delaiMs: 5, vider: true }), {
    synchronisee: false,
    jetees: 0,
  });
});
