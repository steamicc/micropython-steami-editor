import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { carteVerifiee } from './firmware.mjs';

const CONTENU = new TextEncoder().encode('firmware de test');
const SHA256 = createHash('sha256').update(CONTENU).digest('hex');
const URL_BIN = '/firmware/f.bin';

function preparer({ recu = CONTENU, reussi = true, connectee = true } = {}) {
  const flashs = [];
  let coupures = 0;
  const base = {
    get etat() {
      return { connectee };
    },
    async flasherDonnees(id, donnees) {
      flashs.push([id, new Uint8Array(donnees)]);
      return reussi;
    },
  };
  const carte = carteVerifiee(base, {
    sha256: SHA256,
    avantFlash: () => flashs.push('avant'),
    surCoupure: () => coupures++,
    recuperer: async () => ({ ok: true, arrayBuffer: async () => recu.slice().buffer }),
  });
  return { carte, flashs, coupures: () => coupures };
}

test('the pinned firmware is flashed', async () => {
  const { carte, flashs, coupures } = preparer();
  assert.equal(await carte.flasherFirmware('editeur', URL_BIN), true);
  assert.deepEqual(flashs, ['avant', ['editeur', CONTENU]]);
  assert.equal(coupures(), 0);
  assert.equal(carte.etat.connectee, true);
});

test('another file is refused: nothing is flashed', async () => {
  const { carte, flashs, coupures } = preparer({ recu: new TextEncoder().encode('<html>') });
  await assert.rejects(carte.flasherFirmware('editeur', URL_BIN), {
    name: 'ErreurLecteur',
    message: TEXTES.firmwareAltere,
  });
  assert.deepEqual(flashs, []);
  assert.equal(coupures(), 0);
});

test('a flash that fails is signalled, not a board that left before it', async () => {
  const echec = preparer({ reussi: false });
  assert.equal(await echec.carte.flasherFirmware('editeur', URL_BIN), false);
  assert.equal(echec.coupures(), 1);
  const partie = preparer({ reussi: false, connectee: false });
  assert.equal(await partie.carte.flasherFirmware('editeur', URL_BIN), false);
  assert.equal(partie.coupures(), 0);
});
