import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLE_PRELIMINAIRE,
  marquerPreliminaireVu,
  messageAffiche,
  preliminaireVu,
} from './messages.mjs';

test('no message: nothing shown', () => {
  assert.equal(messageAffiche({}), null);
});

test('one message at a time, the most important first', () => {
  const tous = {
    preliminaire: true,
    conseil: true,
    lectureSeule: true,
    erreur: true,
    conflit: true,
    avis: true,
  };
  assert.equal(messageAffiche(tous), 'avis');
  assert.equal(messageAffiche({ ...tous, avis: false }), 'conflit');
  assert.equal(messageAffiche({ ...tous, avis: false, conflit: false }), 'erreur');
  assert.equal(
    messageAffiche({ preliminaire: true, conseil: true, lectureSeule: true }),
    'lectureSeule',
  );
  assert.equal(messageAffiche({ preliminaire: true, conseil: true }), 'conseil');
  assert.equal(messageAffiche({ preliminaire: true }), 'preliminaire');
});

function stockageFactice() {
  const donnees = {};
  return {
    donnees,
    getItem: (cle) => (cle in donnees ? donnees[cle] : null),
    setItem: (cle, valeur) => {
      donnees[cle] = String(valeur);
    },
  };
}

test('the preview notice, once closed, stays closed', () => {
  const stockage = stockageFactice();
  assert.equal(preliminaireVu(stockage), false);
  marquerPreliminaireVu(stockage);
  assert.equal(preliminaireVu(stockage), true);
  assert.ok(CLE_PRELIMINAIRE in stockage.donnees);
});

test('blocked storage: the preview notice shows, and closing it does not throw', () => {
  const bloque = {
    getItem: () => {
      throw new Error('bloqué');
    },
    setItem: () => {
      throw new Error('bloqué');
    },
  };
  assert.equal(preliminaireVu(bloque), false);
  assert.doesNotThrow(() => marquerPreliminaireVu(bloque));
});
