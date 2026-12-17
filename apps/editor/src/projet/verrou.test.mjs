import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arbitrerOnglets, creerVerrou } from './verrou.mjs';

const msg = (type, ongletId, projetId, depuis) => ({ type, ongletId, projetId, depuis });

test('alone, a tab edits', () => {
  assert.deepEqual(arbitrerOnglets([msg('ouvre', 'a', 'p', 1)], 'a'), {
    lectureSeule: false,
    titulaire: 'a',
  });
});

test('the tab that opened the project first holds it', () => {
  const m = [msg('ouvre', 'a', 'p', 1), msg('ouvre', 'b', 'p', 2)];
  assert.equal(arbitrerOnglets(m, 'a').lectureSeule, false);
  assert.deepEqual(arbitrerOnglets(m, 'b'), { lectureSeule: true, titulaire: 'a' });
});

test('the id breaks a tie on the date', () => {
  const m = [msg('ouvre', 'b', 'p', 1), msg('ouvre', 'a', 'p', 1)];
  assert.equal(arbitrerOnglets(m, 'a').lectureSeule, false);
  assert.equal(arbitrerOnglets(m, 'b').lectureSeule, true);
});

test('another project does not count', () => {
  const m = [msg('ouvre', 'a', 'p', 1), msg('ouvre', 'b', 'q', 2)];
  assert.equal(arbitrerOnglets(m, 'b').lectureSeule, false);
});

test('a tab that left no longer holds the project', () => {
  const m = [msg('ouvre', 'a', 'p', 1), msg('ouvre', 'b', 'p', 2), msg('ferme', 'a', 'p', 1)];
  assert.equal(arbitrerOnglets(m, 'b').lectureSeule, false);
});

test('only the last message of a tab counts (it moves to another project)', () => {
  const m = [msg('ouvre', 'a', 'p', 1), msg('ouvre', 'b', 'p', 2), msg('ouvre', 'a', 'q', 3)];
  assert.equal(arbitrerOnglets(m, 'b').lectureSeule, false);
});

// A fake channel: every instance of the same name hears the others, at once.
function fabriqueCanaux() {
  const ouverts = new Set();
  return class FauxCanal {
    constructor(nom) {
      this.nom = nom;
      this.onmessage = null;
      ouverts.add(this);
    }
    postMessage(data) {
      for (const autre of ouverts) {
        if (autre !== this && autre.nom === this.nom) {
          autre.onmessage?.({ data: structuredClone(data) });
        }
      }
    }
    close() {
      ouverts.delete(this);
    }
  };
}

test('two tabs on the same project: the second one is read-only', () => {
  const CanalImpl = fabriqueCanaux();
  const etats = { a: [], b: [] };
  const a = creerVerrou({
    projetId: 'p',
    ongletId: 'a',
    depuis: 1,
    CanalImpl,
    surChangement: (v) => etats.a.push(v),
  });
  const b = creerVerrou({
    projetId: 'p',
    ongletId: 'b',
    depuis: 2,
    CanalImpl,
    surChangement: (v) => etats.b.push(v),
  });
  assert.deepEqual(etats.a, [false]);
  assert.equal(etats.b.at(-1), true);

  // The holder leaves: the other one takes over.
  a.fermer();
  assert.equal(etats.b.at(-1), false);
  b.fermer();
});

test('a tab opened later on another project stays writable', () => {
  const CanalImpl = fabriqueCanaux();
  const vus = [];
  creerVerrou({ projetId: 'p', ongletId: 'a', depuis: 1, CanalImpl, surChangement() {} });
  creerVerrou({
    projetId: 'q',
    ongletId: 'b',
    depuis: 2,
    CanalImpl,
    surChangement: (v) => vus.push(v),
  });
  assert.deepEqual(vus, [false]);
});

test('without BroadcastChannel the tab edits', () => {
  const vus = [];
  creerVerrou({ projetId: 'p', CanalImpl: null, surChangement: (v) => vus.push(v) });
  assert.deepEqual(vus, [false]);
});
