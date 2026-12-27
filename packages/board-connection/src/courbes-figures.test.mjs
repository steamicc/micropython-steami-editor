import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerCourbes } from './courbes.mjs';
import { figuresDesCourbes } from './courbes-figures.mjs';

function etatDe(...lignes) {
  let t = 0;
  const c = creerCourbes({ planifier: (fn) => fn(), maintenant: () => (t += 1000) });
  for (const ligne of lignes) c.ajouter(`${ligne}\n`);
  return c.etat;
}
const tout = { de: 1000, a: 3000 };

test('one figure per graph, with its scale, its times and the last values', () => {
  const [temp, accel] = figuresDesCourbes(
    etatDe('temp: 20', 'accel.x: 0.1 accel.y: 0.2', 'temp: 22'),
    tout,
  );
  assert.equal(temp.titre, 'temp');
  assert.equal(temp.description, 'Courbe temp');
  assert.deepEqual(temp.bornes, { min: '19,9', max: '22,1' });
  assert.deepEqual(temp.temps, ['il y a 2 s', 'il y a 1 s']);
  assert.equal(temp.series[0].titre, null);
  assert.equal(temp.series[0].derniere, '22');
  assert.equal(temp.series[0].morceaux.length, 1);
  assert.equal(accel.description, 'Courbes accel.x et accel.y');
  assert.deepEqual(
    accel.series.map((s) => s.titre),
    ['x', 'y'],
  );
});

test('the same duration has the same text, whenever the program started', () => {
  // 950 ms, but 949.9999… or 950.0000…1 once added to the time of the page.
  const textes = [0, 0.1, 1234.1, 5678.3, 98765.4321].map((debut) => {
    const [f] = figuresDesCourbes(etatDe('a: 1'), { de: 1000 + debut, a: 1000 + debut + 950 });
    return f?.temps[0];
  });
  assert.deepEqual(new Set(textes), new Set(['il y a 1 s']));
});

test('values without a name, a single time, no number', () => {
  const [f] = figuresDesCourbes(etatDe('nan'), { de: 1000, a: 1000 });
  assert.equal(f.titre, 'valeurs');
  assert.equal(f.description, 'Courbe valeur');
  assert.equal(f.bornes, null);
  assert.deepEqual(f.temps, []);
  assert.deepEqual(f.series, [{ nom: '1', titre: null, derniere: '', morceaux: [] }]);
});

test('several values without a name keep their ranks', () => {
  const [f] = figuresDesCourbes(etatDe('1, 2'), { de: 1000, a: 1000 });
  assert.equal(f.description, 'Courbes valeur 1 et valeur 2');
  assert.deepEqual(
    f.series.map((s) => s.titre),
    ['1', '2'],
  );
});

test('what came after the window is left out', () => {
  const figures = figuresDesCourbes(etatDe('a: 1', 'a: 2', 'b: 3'), { de: 1000, a: 1500 });
  assert.deepEqual(
    figures.map((f) => [f.nom, f.series[0].derniere]),
    [['a', '1']],
  );
});

test('two runs of a table are two pieces', () => {
  const etat = etatDe('temps_s;a', '0;1', '1;2', '0;3', '1;4');
  const [f] = figuresDesCourbes(etat, { de: etat.debut, a: etat.lignes.at(-1).t });
  assert.equal(f.series[0].morceaux.length, 2);
});
