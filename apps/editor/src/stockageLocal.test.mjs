import assert from 'node:assert/strict';
import test from 'node:test';
import { conseilDejaVu, marquerConseilVu } from './projet/conseil.mjs';
import { creerControleur } from './projet/controleur.mjs';
import {
  ecrirePreferences,
  lirePreferences,
  PREFERENCES_DEFAUT,
} from './disposition/preferences.mjs';
import { stockageDuNavigateur } from './stockageLocal.mjs';

const refuse = {
  get localStorage() {
    throw new DOMException('Access is denied for this document.', 'SecurityError');
  },
};

test('the storage of the browser, or null when it is refused or missing', () => {
  const localStorage = {};
  assert.equal(stockageDuNavigateur({ localStorage }), localStorage);
  assert.equal(stockageDuNavigateur(refuse), null);
  assert.equal(stockageDuNavigateur({}), null);
});

test('without the storage: the layout by default, no tip, a project in memory', async (t) => {
  const avant = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (avant) Object.defineProperty(globalThis, 'localStorage', avant);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => refuse.localStorage,
  });
  assert.deepEqual(lirePreferences(), PREFERENCES_DEFAUT);
  ecrirePreferences(PREFERENCES_DEFAUT);
  assert.equal(conseilDejaVu(), true);
  marquerConseilVu();
  const c = creerControleur({
    ouvrirBase: () => Promise.reject(new DOMException('refused', 'UnknownError')),
    locks: null,
    CanalImpl: null,
  });
  await c.demarrer();
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
  assert.equal(c.modifierFichier('main.py', 'print(1)'), true);
  c.surDepart();
  await c.arreter();
});
