import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAMP_TERRE,
  DUREE_ACTION_MS,
  DUREE_ROTATION_MS,
  champ,
  creerMouvement,
  gravite,
} from './mouvement.mjs';

const proche = (reel, attendu, message) =>
  reel.forEach((v, i) => assert.ok(Math.abs(v - attendu[i]) < 1e-9, `${message}: ${reel}`));

test('the gravity follows the attitude, as the orientation of the driver reads it', () => {
  const g = (tangage, roulis, cap = 0) => gravite({ cap, tangage, roulis });
  proche(g(0, 0), [0, 0, -1], 'flat, screen up');
  proche(g(180, 0), [0, 0, 1], 'screen down');
  proche(g(90, 0), [1, 0, 0], 'top edge down');
  proche(g(-90, 0), [-1, 0, 0], 'bottom edge down');
  proche(g(0, 90), [0, 1, 0], 'right edge down');
  proche(g(0, -90), [0, -1, 0], 'left edge down');
  proche(g(30, -20, 123), g(30, -20), 'the cap does not change the gravity');
  const [x, y, z] = g(30, -20);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-12, 'always 1 g');
});

function banc() {
  const reglages = {
    cap: 0,
    tangage: 0,
    roulis: 0,
    aimant: 0,
    secousse: -Infinity,
    chute: -Infinity,
    tourner: -Infinity,
  };
  const etat = { temps: 1000 };
  const mouvement = creerMouvement({ reglage: (n) => reglages[n], maintenant: () => etat.temps });
  return { reglages, etat, mesurer: mouvement.mesurer, mouvement };
}

test('a change of the attitude turns the board, until it stops', () => {
  const { reglages, etat, mesurer } = banc();
  assert.deepEqual(mesurer().rotation, [0, 0, 0]);
  etat.temps += 100;
  reglages.tangage = 10;
  assert.deepEqual(mesurer().rotation, [0, 100, 0], '10° in 100 ms about R');
  etat.temps += 2;
  assert.deepEqual(mesurer().rotation, [0, 100, 0], 'the read of the gyroscope, just after');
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

const { horizontal: H, vertical: V } = CHAMP_TERRE;
const cap = (c) => ({ cap: c, tangage: 0, roulis: 0 });
// The heading of the compass of the library: atan2(-x, y), clockwise from the north.
const cap2d = ([x, y]) => (Math.round((Math.atan2(-x, y) * 180) / Math.PI) + 360) % 360;

test('the field of the Earth gives the cap, as the compass of the library reads it', () => {
  proche(champ(cap(0)), [0, H, V], 'flat, the top to the north');
  for (const c of [0, 45, 90, 180, 270, 300]) assert.equal(cap2d(champ(cap(c))), c);
  proche(champ({ cap: 0, tangage: 180, roulis: 0 }), [0, -H, -V], 'screen down');
  const [x, y, z] = champ({ cap: 70, tangage: 25, roulis: -40 });
  assert.ok(Math.abs(Math.hypot(x, y, z) - Math.hypot(H, V)) < 1e-9, 'the same strength');
  proche(champ(cap(0), 60), [0, H, V + 60], 'a magnet above the screen');
});

test('turning the cap turns the board about U; turning in every direction sweeps it all', () => {
  const { reglages, etat, mesurer, mouvement } = banc();
  mesurer();
  etat.temps += 100;
  reglages.cap = 350;
  assert.deepEqual(mesurer().rotation, [0, 0, -100], '10° counterclockwise, across the north');

  reglages.tourner = etat.temps;
  const vus = [[], [], []];
  for (let t = 0; t < DUREE_ROTATION_MS; t += 100) {
    etat.temps += 100;
    mouvement.champ().forEach((v, i) => vus[i].push(v));
  }
  for (const axe of vus) {
    const etendue = Math.max(...axe) - Math.min(...axe);
    // calibrate() of the library wants 200 LSB of 0.15 µT on each axis.
    assert.ok(etendue > 200 * 0.15, `range ${etendue}`);
  }
  etat.temps += 100;
  proche(mouvement.champ(), champ(cap(350)), 'still again, as before');
});
