import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerAdresse } from './adresse.mjs';
import { encoderPartage } from './projet/partage.mjs';

const FICHIERS = [{ nom: 'main.py', contenu: 'print("recu")\n' }];

function monter(hash = '', { search = '', quitter = () => true } = {}) {
  const ecouteurs = new Set();
  const location = { hash, search, pathname: '/' };
  const fenetre = {
    location,
    history: {
      state: null,
      // Like the browser: no "hashchange" event.
      replaceState(_etat, _titre, url) {
        const u = new URL(url, 'https://exemple.test/');
        location.hash = u.hash;
        location.search = u.search;
      },
    },
    addEventListener: (type, f) => type === 'hashchange' && ecouteurs.add(f),
    removeEventListener: (type, f) => type === 'hashchange' && ecouteurs.delete(f),
  };
  const adresse = creerAdresse({ fenetre, peutQuitterPreparer: quitter });
  return {
    adresse,
    location,
    ecouteurs,
    aller(suivant) {
      location.hash = suivant;
      for (const f of ecouteurs) f();
    },
  };
}

test('the view follows the address, and one listener serves everyone', () => {
  const { adresse, aller, ecouteurs } = monter();
  const vues = [];
  const partir = [1, 2].map(() => adresse.abonner(() => vues.push(adresse.vue())));
  assert.equal(ecouteurs.size, 1);
  assert.equal(adresse.vue(), 'editeur');
  aller('#preparer');
  aller('#autre');
  assert.deepEqual(vues, ['preparer', 'preparer', 'editeur', 'editeur']);
  partir[0]();
  assert.equal(ecouteurs.size, 1);
  partir[1]();
  assert.equal(ecouteurs.size, 0);
  assert.equal(monter('#preparer').adresse.vue(), 'preparer');
});

// React subscribes after the first paint: an address changed in between is
// caught at once, not lost until the next change.
test('an address changed before anyone listens is followed at the first subscription', () => {
  const { adresse, location } = monter('#preparer');
  location.hash = '#projet=abc';
  const vues = [];
  adresse.abonner(() => vues.push(adresse.vue()));
  assert.equal(adresse.vue(), 'editeur');
  assert.deepEqual(vues, ['editeur']);
});

test('the same catch-up keeps a board being prepared on screen', () => {
  const { adresse, location } = monter('#preparer', { quitter: () => false });
  location.hash = '#projet=abc';
  let appels = 0;
  adresse.abonner(() => (appels += 1));
  assert.equal(adresse.vue(), 'preparer');
  assert.equal(location.hash, '#preparer');
  assert.equal(appels, 0);
});

test('a board being prepared: the address comes back, and nobody is told', () => {
  let reponse = false;
  let demandes = 0;
  const { adresse, aller, location } = monter('#preparer', {
    quitter() {
      demandes += 1;
      return reponse;
    },
  });
  let appels = 0;
  adresse.abonner(() => (appels += 1));
  aller('#projet=abc');
  assert.equal(adresse.vue(), 'preparer');
  assert.equal(location.hash, '#preparer');
  assert.equal(appels, 0);
  reponse = true;
  aller('');
  assert.equal(adresse.vue(), 'editeur');
  assert.equal(appels, 1);
  // From the editor, nothing is asked.
  aller('#preparer');
  assert.equal(demandes, 2);
});

test('a long link waits in the address until it is taken, once', async () => {
  const { adresse, aller, location } = monter('#preparer');
  adresse.abonner(() => {});
  const fragment = await encoderPartage({ nom: 'Recu', fichiers: FICHIERS });
  aller(`#${fragment}`);
  assert.equal(adresse.vue(), 'editeur');
  assert.equal(location.hash, `#${fragment}`);
  const lu = adresse.prendreLien();
  assert.equal(location.hash, '');
  assert.deepEqual((await lu).projet, { nom: 'Recu (partagé)', fichiers: FICHIERS });
  assert.equal(await adresse.prendreLien(), null);
});

test('a short link is left where it is', async () => {
  const { adresse, location } = monter('#p=abc');
  assert.equal(await adresse.prendreLien(), null);
  assert.equal(location.hash, '#p=abc');
});

test('the example is read without a change, then removed when asked', () => {
  const { adresse, location } = monter('#preparer', { search: '?exemple=ecran/montre' });
  assert.deepEqual(adresse.exemple(), { id: 'ecran/montre' });
  assert.equal(location.search, '?exemple=ecran/montre');
  adresse.retirerExemple();
  assert.equal(location.search, '');
  assert.equal(location.hash, '#preparer');
  assert.equal(adresse.exemple(), null);
});
