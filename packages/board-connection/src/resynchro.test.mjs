// Tests de la resynchronisation du DAPLink (resynchro.mjs), avec un faux transport.
// Lancer : npm run test:js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { resynchroniser } from './resynchro.mjs';

// Faux transport DAP.js : la file du DAPLink contient d'abord les réponses
// orphelines, puis, après chaque commande écrite, sa réponse (1er octet : le
// numéro de la commande).
// retardes : nombre de commandes dont la réponse n'arrive qu'à l'écriture
// suivante (DAPLink lent, réponse après le délai d'attente).
class FauxTransport {
  constructor({ orphelines = [], muet = false, panneOuverture = null, retardes = 0 } = {}) {
    this.file = orphelines.map((id) => new DataView(new Uint8Array([id, 0]).buffer));
    this.muet = muet;
    this.panneOuverture = panneOuverture;
    this.retardes = retardes;
    this.enRetard = [];
    this.ouvert = false;
    this.fermetures = 0;
    this.ecrits = [];
    // Lectures USB lancées (transferIn), et celles qui attendent une réponse.
    this.lectures = 0;
    this.attentes = [];
  }

  livrer(reponse) {
    const attente = this.attentes.shift();
    if (attente) attente(reponse);
    else this.file.push(reponse);
  }

  async open() {
    this.ouvert = true; // device.open() a réussi avant claimInterface
    if (this.panneOuverture) throw this.panneOuverture;
  }

  async write(donnees) {
    this.ecrits.push([...donnees]);
    if (this.muet) return;
    for (const reponse of this.enRetard.splice(0)) this.livrer(reponse);
    const reponse = new DataView(new Uint8Array([donnees[0], 0x02]).buffer);
    if (this.retardes > 0) {
      this.retardes -= 1;
      this.enRetard.push(reponse);
    } else {
      this.livrer(reponse);
    }
  }

  // Comme transferIn : chaque lecture lancée prend la prochaine réponse, même
  // si personne ne l'attend plus. Rien ne vient : elle reste en attente.
  read() {
    this.lectures += 1;
    if (this.file.length) return Promise.resolve(this.file.shift());
    return new Promise((resolve) => {
      this.attentes.push(resolve);
    });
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

test('resynchroniser : neuf réponses orphelines, toutes jetées (issue #88)', async () => {
  const t = new FauxTransport({ orphelines: Array(9).fill(0x83) });
  assert.deepEqual(await resynchroniser(t), { synchronisee: true, jetees: 9 });
  assert.equal(t.file.length, 0, 'plus rien dans la file pour DAP.js');
});

test('resynchroniser : réponse après le délai, DAP_Info renvoyé et les deux réponses lues', async () => {
  const t = new FauxTransport({ retardes: 1 });
  assert.deepEqual(await resynchroniser(t, { delaiMs: 5 }), { synchronisee: true, jetees: 0 });
  assert.deepEqual(t.ecrits, [
    [0x00, 0x04],
    [0x00, 0x04],
  ]);
  assert.equal(t.file.length, 0, 'aucune réponse à DAP_Info laissée à DAP.js');
  assert.equal(t.attentes.length, 0, 'aucune lecture USB perdue ni laissée en attente');
  assert.equal(t.lectures, 2, 'la lecture restée en attente est reprise, pas doublée');
});

test('resynchroniser : DAPLink muet, DAP_Info renvoyé au plus relances fois', async () => {
  const t = new FauxTransport({ muet: true });
  assert.deepEqual(await resynchroniser(t, { delaiMs: 5, relances: 2 }), {
    synchronisee: false,
    jetees: 0,
  });
  assert.equal(t.ecrits.length, 3);
  assert.equal(t.lectures, 1, 'une seule lecture USB, reprise à chaque attente');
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
