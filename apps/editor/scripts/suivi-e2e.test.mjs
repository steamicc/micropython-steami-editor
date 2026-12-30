import assert from 'node:assert/strict';
import { test } from 'node:test';
import SuiviE2e from './suivi-e2e.mjs';

const essai = (line) => ({ location: { file: '/depot/apps/editor/e2e/demo.spec.mjs', line } });

function creer(t, total) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const lignes = [];
  const suivi = new SuiviE2e({ ecrire: (l) => lignes.push(l.trim()), libre: () => 3 * 2 ** 30 });
  suivi.onBegin({}, { allTests: () => Array(total).fill() });
  return { suivi, lignes };
}

test('each minute: what is done, the free memory and the tests under way', (t) => {
  const { suivi, lignes } = creer(t, 3);
  const [fini, bloque] = [essai(10), essai(155)];
  suivi.onTestBegin(fini);
  t.mock.timers.tick(48_000);
  suivi.onTestBegin(bloque);
  suivi.onTestEnd(fini);
  assert.deepEqual(lignes, []);
  t.mock.timers.tick(12_000);
  assert.deepEqual(lignes, [
    '[e2e] 1 min: 1/3 done, 3.0 GB free; running: demo.spec.mjs:155 (12 s)',
  ]);
  t.mock.timers.tick(60_000);
  assert.match(lignes[1], /2 min: .*demo\.spec\.mjs:155 \(72 s\)$/);
});

test('a run that is cut names the test it stopped on', (t) => {
  const { suivi, lignes } = creer(t, 2);
  suivi.onTestBegin(essai(155));
  t.mock.timers.tick(5_000);
  suivi.onEnd();
  assert.match(lignes.at(-1), /running: demo\.spec\.mjs:155 \(5 s\)$/);
});

test('a run that ends well adds nothing, then or later', (t) => {
  const { suivi, lignes } = creer(t, 1);
  const seul = essai(10);
  suivi.onTestBegin(seul);
  suivi.onTestEnd(seul);
  suivi.onEnd();
  t.mock.timers.tick(120_000);
  assert.deepEqual(lignes, []);
});
