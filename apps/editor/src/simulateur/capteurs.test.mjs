import assert from 'node:assert/strict';
import test from 'node:test';
import { CAPTEURS, GROUPES_CAPTEURS, cranDe, grouperCapteurs } from './capteurs.mjs';

test('the magnet: small values one by one, up to a real one against the board', () => {
  const { crans } = CAPTEURS.find((c) => c.id === 'aimant');
  assert.deepEqual([crans[0], crans[50], crans.at(-1)], [0, 50, 3000]);
  assert.ok(crans.every((v, i) => i === 0 || v > crans[i - 1]));
  assert.equal(cranDe(crans, 50), 50);
  assert.equal(crans[cranDe(crans, 702)], 700);
  assert.equal(crans[cranDe(crans, 9000)], 3000);
});

test('every sensor belongs to a named usage group, and empty groups are omitted', () => {
  for (const capteur of CAPTEURS) {
    assert.ok(GROUPES_CAPTEURS.includes(capteur.groupe), capteur.id);
  }
  const tous = grouperCapteurs(CAPTEURS);
  assert.deepEqual(
    tous.map((g) => g.id),
    GROUPES_CAPTEURS,
  );
  assert.equal(
    tous.reduce((n, g) => n + g.capteurs.length, 0),
    CAPTEURS.length,
  );
  const sansAmbiance = grouperCapteurs(CAPTEURS.filter((c) => c.groupe !== 'ambiance'));
  assert.deepEqual(
    sansAmbiance.map((g) => g.id),
    ['mouvement', 'alimentation'],
  );
});
