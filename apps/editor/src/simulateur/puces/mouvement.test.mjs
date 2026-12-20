import assert from 'node:assert/strict';
import test from 'node:test';
import { DUREE_ACTION_MS, creerMouvement, gravite } from './mouvement.mjs';

const proche = (reel, attendu, message) =>
  reel.forEach((v, i) => assert.ok(Math.abs(v - attendu[i]) < 1e-9, `${message}: ${reel}`));

test('the gravity follows the attitude, as the orientation of the driver reads it', () => {
  proche(gravite(0, 0), [0, 0, -1], 'flat, screen up');
  proche(gravite(180, 0), [0, 0, 1], 'screen down');
  proche(gravite(90, 0), [1, 0, 0], 'top edge down');
  proche(gravite(-90, 0), [-1, 0, 0], 'bottom edge down');
  proche(gravite(0, 90), [0, 1, 0], 'right edge down');
  proche(gravite(0, -90), [0, -1, 0], 'left edge down');
  const [x, y, z] = gravite(30, -20);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-12, 'always 1 g');
});

function banc() {
  const reglages = { tangage: 0, roulis: 0, secousse: -Infinity, chute: -Infinity };
  const etat = { temps: 1000 };
  const mouvement = creerMouvement({ reglage: (n) => reglages[n], maintenant: () => etat.temps });
  return { reglages, etat, mesurer: mouvement.mesurer };
}

test('a change of the attitude turns the board, until it stops', () => {
  const { reglages, etat, mesurer } = banc();
  assert.deepEqual(mesurer().rotation, [0, 0, 0]);
  etat.temps += 100;
  reglages.tangage = 10;
  assert.deepEqual(mesurer().rotation, [-0, 100, 0], '10° in 100 ms about R');
  etat.temps += 2;
  assert.deepEqual(mesurer().rotation, [-0, 100, 0], 'the read of the gyroscope, just after');
  etat.temps += 48;
  reglages.roulis = -5;
  assert.deepEqual(mesurer().rotation, [100, 0, 0], 'about T: 5° in 50 ms since the last change');
  etat.temps += 200;
  assert.deepEqual(mesurer().rotation, [0, 0, 0], 'still');
});

test('a shake lasts one second, a fall too, and the fall wins', () => {
  const { reglages, etat, mesurer } = banc();
  reglages.secousse = etat.temps;
  const { acceleration, rotation } = mesurer();
  assert.ok(Math.hypot(...acceleration) > 2, 'is_shaken: more than 2 g');
  assert.equal(Math.abs(rotation[2]), 200);
  etat.temps += 50;
  assert.ok(mesurer().acceleration[0] < 0, 'the other way');
  etat.temps += DUREE_ACTION_MS;
  proche(mesurer().acceleration, [0, 0, -1], 'at rest again');

  reglages.chute = etat.temps;
  reglages.secousse = etat.temps;
  assert.deepEqual(mesurer(), { acceleration: [0, 0, 0], rotation: [0, 0, 0] });
  etat.temps += DUREE_ACTION_MS;
  proche(mesurer().acceleration, [0, 0, -1], 'it fell');
});
