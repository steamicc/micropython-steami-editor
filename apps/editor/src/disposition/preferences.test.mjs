import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLE_PREFERENCES,
  CLE_PREFERENCES_PRESENTATION,
  PREFERENCES_DEFAUT,
  PREFERENCES_PRESENTATION_DEFAUT,
  basculer,
  choisirOnglet,
  choisirOngletGauche,
  montrerOngletGauche,
  ecrirePreferences,
  lirePreferences,
} from './preferences.mjs';

function stockageFactice(contenu = {}) {
  const donnees = { ...contenu };
  return {
    getItem: (cle) => (cle in donnees ? donnees[cle] : null),
    setItem: (cle, valeur) => {
      donnees[cle] = String(valeur);
    },
  };
}

test('empty storage gives the defaults', () => {
  assert.deepEqual(lirePreferences(stockageFactice()), PREFERENCES_DEFAUT);
});

test('defaults: three visible panels, the simulator shown first, the bottom at its own size', () => {
  assert.deepEqual(PREFERENCES_DEFAUT, {
    gauche: true,
    bas: true,
    droite: true,
    tailles: { gauche: 17, bas: null, droite: 26, simulateur: null },
    ongletBas: 'simulateur',
    ongletGauche: 'fichiers',
  });
});

test('the console nobody resized keeps its own size, even saved by an older version', () => {
  const lire = (bas) =>
    lirePreferences(
      stockageFactice({
        [CLE_PREFERENCES]: JSON.stringify({ version: 1, tailles: { gauche: 22, bas, droite: 26 } }),
      }),
    ).tailles.bas;
  assert.equal(lire(30), null); // the default before
  assert.equal(lire(null), null);
  assert.equal(lire(31), 31);
});

test('the left panel nobody resized takes its new default, saved by an older version', () => {
  const lire = (gauche) =>
    lirePreferences(
      stockageFactice({ [CLE_PREFERENCES]: JSON.stringify({ version: 1, tailles: { gauche } }) }),
    ).tailles.gauche;
  assert.equal(lire(22), 17); // the default before
  assert.equal(lire(23), 23);
});

test('corrupted JSON gives the defaults', () => {
  const stockage = stockageFactice({ [CLE_PREFERENCES]: '{pas du json' });
  assert.deepEqual(lirePreferences(stockage), PREFERENCES_DEFAUT);
});

test('another version gives the defaults', () => {
  const stockage = stockageFactice({
    [CLE_PREFERENCES]: JSON.stringify({ version: 2, gauche: false }),
  });
  assert.deepEqual(lirePreferences(stockage), PREFERENCES_DEFAUT);
});

test('a read that throws gives the defaults', () => {
  const stockage = {
    getItem: () => {
      throw new Error('forbidden');
    },
  };
  assert.deepEqual(lirePreferences(stockage), PREFERENCES_DEFAUT);
});

test('write then read round-trips', () => {
  const stockage = stockageFactice();
  const prefs = {
    gauche: false,
    bas: true,
    droite: false,
    tailles: { gauche: 30, bas: 40, droite: 15, simulateur: 55 },
    ongletBas: 'courbes',
    ongletGauche: 'exemples',
  };
  ecrirePreferences(prefs, stockage);
  assert.deepEqual(lirePreferences(stockage), prefs);
});

test('basculer flips one panel without touching the original', () => {
  const avant = structuredClone(PREFERENCES_DEFAUT);
  const apres = basculer(PREFERENCES_DEFAUT, 'bas');
  assert.equal(apres.bas, false);
  assert.equal(apres.gauche, true);
  assert.equal(PREFERENCES_DEFAUT.bas, true);
  assert.deepEqual(PREFERENCES_DEFAUT, avant);
  assert.equal(basculer(apres, 'bas').bas, true);
});

test('basculer refuses an unknown panel', () => {
  assert.throws(() => basculer(PREFERENCES_DEFAUT, 'haut'), RangeError);
});

test('a size outside [10, 60] goes back to its default', () => {
  const stockage = stockageFactice({
    [CLE_PREFERENCES]: JSON.stringify({
      version: 1,
      gauche: false,
      tailles: { gauche: 5, bas: 61, droite: 40 },
    }),
  });
  const prefs = lirePreferences(stockage);
  assert.deepEqual(prefs.tailles, { gauche: 17, bas: null, droite: 40, simulateur: null });
  assert.equal(prefs.gauche, false);
});

test('bounds 10 and 60 are accepted; non-numbers are refused', () => {
  const stockage = stockageFactice({
    [CLE_PREFERENCES]: JSON.stringify({
      version: 1,
      tailles: { gauche: 10, bas: 60, droite: '40' },
    }),
  });
  assert.deepEqual(lirePreferences(stockage).tailles, {
    gauche: 10,
    bas: 60,
    droite: 26,
    simulateur: null,
  });
});

test('the tab of the bottom panel is read and kept', () => {
  const lire = (ongletBas) =>
    lirePreferences(
      stockageFactice({ [CLE_PREFERENCES]: JSON.stringify({ version: 1, ongletBas }) }),
    ).ongletBas;
  assert.equal(lire('courbes'), 'courbes');
  assert.equal(lire('analyseur'), 'analyseur');
  assert.equal(lire('console'), 'console');
  assert.equal(lire('simulateur'), 'simulateur');
  assert.equal(lire('graphique'), 'simulateur');
  assert.equal(lire(3), 'simulateur');
  assert.equal(lire(undefined), 'simulateur');
});

test('a layout saved before the tabs shows the first one', () => {
  const stockage = stockageFactice({
    [CLE_PREFERENCES]: JSON.stringify({ version: 1, gauche: false, tailles: { gauche: 30 } }),
  });
  assert.equal(lirePreferences(stockage).ongletBas, 'simulateur');
});

test('choisirOnglet changes the tab without touching the original', () => {
  const apres = choisirOnglet(PREFERENCES_DEFAUT, 'courbes');
  assert.equal(apres.ongletBas, 'courbes');
  assert.equal(apres.bas, true);
  assert.equal(PREFERENCES_DEFAUT.ongletBas, 'simulateur');
  assert.equal(choisirOnglet(apres, 'console').ongletBas, 'console');
  assert.equal(choisirOnglet(apres, 'analyseur').ongletBas, 'analyseur');
});

test('choisirOnglet refuses an unknown tab', () => {
  assert.throws(() => choisirOnglet(PREFERENCES_DEFAUT, 'graphique'), RangeError);
});

test('the tab of the left panel is read and kept; the files otherwise', () => {
  const lire = (contenu) =>
    lirePreferences(
      stockageFactice({ [CLE_PREFERENCES]: JSON.stringify({ version: 1, ...contenu }) }),
    ).ongletGauche;
  assert.equal(lire({ ongletGauche: 'exemples' }), 'exemples');
  assert.equal(lire({ ongletGauche: 'reference' }), 'reference');
  assert.equal(lire({ ongletGauche: 'fichiers' }), 'fichiers');
  assert.equal(lire({ ongletGauche: 'console' }), 'fichiers');
  assert.equal(lire({ ongletGauche: 3 }), 'fichiers');
  // Saved before this tab.
  assert.equal(lire({ gauche: false, ongletBas: 'courbes' }), 'fichiers');
});

test('choisirOngletGauche changes the tab without touching the original, and refuses another', () => {
  const apres = choisirOngletGauche(PREFERENCES_DEFAUT, 'exemples');
  assert.equal(apres.ongletGauche, 'exemples');
  assert.equal(apres.ongletBas, 'simulateur');
  assert.equal(PREFERENCES_DEFAUT.ongletGauche, 'fichiers');
  assert.throws(() => choisirOngletGauche(PREFERENCES_DEFAUT, 'console'), RangeError);
});

test('montrerOngletGauche also shows the panel when it is hidden', () => {
  const cachee = { ...PREFERENCES_DEFAUT, gauche: false };
  const apres = montrerOngletGauche(cachee, 'exemples');
  assert.deepEqual(apres, { ...PREFERENCES_DEFAUT, gauche: true, ongletGauche: 'exemples' });
  assert.equal(cachee.gauche, false);
});

test('presentation mode: its own key and defaults, code first', () => {
  assert.equal(CLE_PREFERENCES_PRESENTATION, 'steami-editeur.disposition-presentation.v1');
  assert.deepEqual(PREFERENCES_PRESENTATION_DEFAUT, {
    ...PREFERENCES_DEFAUT,
    gauche: false,
    droite: true,
    ongletBas: 'console',
    tailles: { ...PREFERENCES_DEFAUT.tailles, droite: 40 },
  });
  assert.deepEqual(
    lirePreferences(stockageFactice(), { presentation: true }),
    PREFERENCES_PRESENTATION_DEFAUT,
  );
});

test('presentation mode reads and writes its own key only', () => {
  const stockage = stockageFactice();
  ecrirePreferences({ ...PREFERENCES_DEFAUT, gauche: false }, stockage, { presentation: true });
  assert.equal(stockage.getItem(CLE_PREFERENCES), null);
  assert.equal(lirePreferences(stockage, { presentation: true }).gauche, false);
  assert.deepEqual(lirePreferences(stockage), PREFERENCES_DEFAUT);
  ecrirePreferences(PREFERENCES_DEFAUT, stockage);
  assert.equal(JSON.parse(stockage.getItem(CLE_PREFERENCES_PRESENTATION)).gauche, false);
});

test('the right panel size is capped at 45 % in presentation mode only', () => {
  const stockage = stockageFactice({
    [CLE_PREFERENCES]: JSON.stringify({ version: 1, tailles: { droite: 50 } }),
    [CLE_PREFERENCES_PRESENTATION]: JSON.stringify({ version: 1, tailles: { droite: 50 } }),
  });
  assert.equal(lirePreferences(stockage).tailles.droite, 50);
  assert.equal(lirePreferences(stockage, { presentation: true }).tailles.droite, 45);
});
