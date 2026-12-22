import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAppareils, nomsDesAppareils } from './appareils.mjs';

const CARTE = 'c0:00:00:00:00:01';

// A kind of device that only remembers what it is asked.
function banc(options = {}) {
  const nom = `appareils-test-${Math.random()}`;
  const crees = [];
  let changements = 0;
  const kind = (id, texte) => ({
    id,
    nom: texte,
    utile: () => false,
    charger: async () => ({
      Vue: () => null,
      creer(args) {
        const appareil = { args, lus: [], ferme: false };
        appareil.programme = (fichiers) => appareil.lus.push(fichiers);
        appareil.fermer = () => (appareil.ferme = true);
        crees.push(appareil);
        return appareil;
      },
    }),
  });
  const appareils = creerAppareils({
    carte: CARTE,
    ouvrirCanal: () => new BroadcastChannel(nom),
    surChangement: () => (changements += 1),
    catalogue: [
      kind('a', 'Alpha'),
      kind('b', 'Beta'),
      { id: 'casse', nom: 'Cassé', charger: () => Promise.reject(new Error('network')) },
    ],
    ...options,
  });
  const noms = () => [...nomsDesAppareils(appareils.liste, (n, i) => `${n} ${i}`).values()];
  return { appareils, crees, noms, changements: () => changements };
}

test('a device added: unfolded, with its radio and the program shown', async () => {
  const b = banc();
  try {
    const fichiers = [{ nom: 'main.py', contenu: '' }];
    b.appareils.programme(fichiers);
    await b.appareils.ajouter('a');
    const [{ cle, ouvert, adresse, Vue }] = b.appareils.liste;
    assert.ok(ouvert && Vue);
    assert.equal(b.crees[0].args.carte, CARTE);
    assert.equal(b.crees[0].args.radio.adresse, adresse);
    assert.deepEqual(b.crees[0].lus, [fichiers]);
    b.appareils.programme(fichiers);
    b.appareils.programme([]);
    assert.deepEqual(b.crees[0].lus, [fichiers, []]);
    const avant = b.changements();
    b.crees[0].args.surChangement();
    assert.equal(b.changements(), avant + 1);
    b.appareils.deplier(cle, false);
    assert.equal(b.appareils.liste[0].ouvert, false);
  } finally {
    b.appareils.fermer();
  }
});

test('the names: a number only when there are two of a kind, and it does not move', async () => {
  const b = banc();
  try {
    await b.appareils.ajouter('a');
    await b.appareils.ajouter('b');
    assert.deepEqual(b.noms(), ['Alpha', 'Beta']);
    await b.appareils.ajouter('a');
    await b.appareils.ajouter('a');
    assert.deepEqual(b.noms(), ['Alpha 1', 'Beta', 'Alpha 2', 'Alpha 3']);
    b.appareils.retirer(b.appareils.liste[0].cle);
    assert.deepEqual(b.noms(), ['Beta', 'Alpha 2', 'Alpha 3']);
    b.appareils.retirer(b.appareils.liste[1].cle);
    assert.deepEqual(b.noms(), ['Beta', 'Alpha']);
    await b.appareils.ajouter('a');
    assert.deepEqual(b.noms(), ['Beta', 'Alpha 1', 'Alpha 2']);
    assert.deepEqual(
      b.crees.map((a) => a.ferme),
      [true, false, true, false, false],
    );
  } finally {
    b.appareils.fermer();
  }
});

test('an extension that does not load leaves the list as it was', async () => {
  const b = banc();
  await assert.rejects(b.appareils.ajouter('casse'), /network/);
  assert.deepEqual(b.appareils.liste, []);
  b.appareils.retirer(12);
  assert.equal(b.changements(), 0);
});

test('the page closes: every device ends, and one that was loading does not start', async () => {
  const b = banc();
  await b.appareils.ajouter('a');
  const enRoute = b.appareils.ajouter('b');
  b.appareils.fermer();
  await enRoute;
  assert.equal(b.crees.length, 1);
  assert.ok(b.crees[0].ferme);
});
