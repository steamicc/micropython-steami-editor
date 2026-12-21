import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLE_PRESENTATION,
  PALIERS,
  PRESENTATION_DEFAUT,
  basculerPresentation,
  changerEchelle,
  echelleMax,
  echelleMin,
  ecrirePresentation,
  lirePresentation,
} from './presentation.mjs';

function stockageFactice(contenu = {}) {
  const donnees = { ...contenu };
  return {
    getItem: (cle) => (cle in donnees ? donnees[cle] : null),
    setItem: (cle, valeur) => {
      donnees[cle] = String(valeur);
    },
  };
}

const avec = (contenu) =>
  stockageFactice({
    [CLE_PRESENTATION]: typeof contenu === 'string' ? contenu : JSON.stringify(contenu),
  });

test('constants', () => {
  assert.equal(CLE_PRESENTATION, 'steami-editeur.presentation.v1');
  assert.deepEqual(PALIERS, [1.5, 2, 2.5, 3]);
  assert.deepEqual(PRESENTATION_DEFAUT, { actif: false, echelle: 2 });
});

test('empty storage gives the defaults', () => {
  assert.deepEqual(lirePresentation(stockageFactice()), { actif: false, echelle: 2 });
});

test('invalid JSON gives the defaults', () => {
  assert.deepEqual(lirePresentation(avec('{pas du json')), PRESENTATION_DEFAUT);
});

test('a saved state is read', () => {
  assert.deepEqual(lirePresentation(avec({ version: 1, actif: true, echelle: 2.5 })), {
    actif: true,
    echelle: 2.5,
  });
});

test('a scale outside the steps goes back to 2', () => {
  assert.deepEqual(lirePresentation(avec({ version: 1, actif: true, echelle: 7 })), {
    actif: true,
    echelle: 2,
  });
});

test('another version gives the defaults', () => {
  assert.deepEqual(
    lirePresentation(avec({ version: 2, actif: true, echelle: 3 })),
    PRESENTATION_DEFAUT,
  );
});

test('a read that throws gives the defaults', () => {
  const stockage = {
    getItem: () => {
      throw new Error('forbidden');
    },
  };
  assert.deepEqual(lirePresentation(stockage), PRESENTATION_DEFAUT);
});

test('write then read round-trips', () => {
  const stockage = stockageFactice();
  ecrirePresentation({ actif: true, echelle: 3 }, stockage);
  assert.equal(JSON.parse(stockage.getItem(CLE_PRESENTATION)).version, 1);
  assert.deepEqual(lirePresentation(stockage), { actif: true, echelle: 3 });
});

test('a storage that throws on setItem does not throw', () => {
  const stockage = {
    setItem: () => {
      throw new Error('full');
    },
  };
  assert.doesNotThrow(() => ecrirePresentation(PRESENTATION_DEFAUT, stockage));
});

test('changerEchelle moves to the neighbouring step, bounded', () => {
  assert.deepEqual(changerEchelle({ actif: true, echelle: 2 }, 1), { actif: true, echelle: 2.5 });
  assert.deepEqual(changerEchelle({ actif: true, echelle: 2 }, -1), { actif: true, echelle: 1.5 });
  const max = { actif: true, echelle: 3 };
  const min = { actif: true, echelle: 1.5 };
  assert.equal(changerEchelle(max, 1), max);
  assert.equal(changerEchelle(min, -1), min);
});

test('echelleMin and echelleMax tell the bounds', () => {
  assert.equal(echelleMin({ actif: true, echelle: 1.5 }), true);
  assert.equal(echelleMin({ actif: true, echelle: 2 }), false);
  assert.equal(echelleMax({ actif: true, echelle: 3 }), true);
  assert.equal(echelleMax({ actif: true, echelle: 2.5 }), false);
});

test('basculerPresentation flips actif and keeps the scale', () => {
  const avant = { actif: false, echelle: 2.5 };
  assert.deepEqual(basculerPresentation(avant), { actif: true, echelle: 2.5 });
  assert.equal(avant.actif, false);
  assert.equal(basculerPresentation(basculerPresentation(avant)).actif, false);
});
