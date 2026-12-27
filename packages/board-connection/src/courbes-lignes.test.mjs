import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LONGUEUR_MAX_LIGNE, lireEntete, lireLigne, lireTableau } from './courbes-lignes.mjs';

const nu = (...valeurs) =>
  valeurs.map((valeur, i) => ({ graphique: '', serie: String(i + 1), valeur }));

test('the length limit is 200', () => {
  assert.equal(LONGUEUR_MAX_LIGNE, 200);
});

test('a single number', () => {
  assert.deepEqual(lireLigne('21.5'), nu(21.5));
  assert.deepEqual(lireLigne('-3'), nu(-3));
  assert.deepEqual(lireLigne('1e-05'), nu(1e-5));
  assert.deepEqual(lireLigne('.5'), nu(0.5));
  assert.deepEqual(lireLigne('-0.004'), nu(-0.004));
});

test('unnamed lists get ranks from 1', () => {
  assert.deepEqual(lireLigne('11,3,45'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('11, 3, 45'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('(11, 3, 45)'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('[11, 3, 45]'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('(0.02, -0.01, 1.0)'), nu(0.02, -0.01, 1));
  assert.deepEqual(lireLigne('(7,)'), nu(7));
  assert.deepEqual(lireLigne('(1, 2,)'), nu(1, 2));
});

test('named values', () => {
  const attendu = [{ graphique: 'temp', serie: 'temp', valeur: 21.5 }];
  assert.deepEqual(lireLigne('temp:21.5'), attendu);
  assert.deepEqual(lireLigne('temp: 21.5'), attendu);
  assert.deepEqual(lireLigne('temp : 21.5'), attendu);
});

test('a dotted name splits at the first dot only', () => {
  assert.deepEqual(lireLigne('accel.x:0.12'), [{ graphique: 'accel', serie: 'x', valeur: 0.12 }]);
  assert.deepEqual(lireLigne('a.b.c:1'), [{ graphique: 'a', serie: 'b.c', valeur: 1 }]);
  assert.equal(lireLigne('a.:1'), null);
});

test('several named pairs, in order', () => {
  assert.deepEqual(lireLigne('accel.x: 0.02 accel.y: -0.01'), [
    { graphique: 'accel', serie: 'x', valeur: 0.02 },
    { graphique: 'accel', serie: 'y', valeur: -0.01 },
  ]);
  assert.deepEqual(lireLigne('a:1   b:2'), [
    { graphique: 'a', serie: 'a', valeur: 1 },
    { graphique: 'b', serie: 'b', valeur: 2 },
  ]);
});

test('nan and inf give NaN', () => {
  const [v] = lireLigne('temp: nan');
  assert.equal(v.serie, 'temp');
  assert.ok(Number.isNaN(v.valeur));
  for (const ligne of ['inf', '-inf', 'nan', '(nan, 1)']) {
    assert.ok(Number.isNaN(lireLigne(ligne)[0].valeur), ligne);
  }
  assert.equal(lireLigne('(nan, 1)')[1].valeur, 1);
});

test('surrounding spaces and CR are ignored', () => {
  assert.deepEqual(lireLigne('  21.5\r'), nu(21.5));
});

test('text is null', () => {
  for (const ligne of [
    'Bonjour',
    'Température : 21,5 °C',
    'temp:',
    'x=3',
    '1,',
    '(1, a)',
    'True',
    '',
    '   ',
    '()',
    '[1,]',
    '(1, 2',
    '1 2',
    'temp: 1,2',
    'a: 1 2',
    '1, b:2',
    '3d: 1',
    '-x: 1',
    '.x: 1',
    '1.2.3',
    '1e',
    '0x10',
    '+',
  ]) {
    assert.equal(lireLigne(ligne), null, JSON.stringify(ligne));
  }
  assert.equal(lireLigne('1'.repeat(201)), null);
});

test('a line of exactly 200 characters is read', () => {
  assert.equal(lireLigne('1'.repeat(200)).length, 1);
});

test('named pairs may be separated by commas (MakeCode)', () => {
  const xy = [
    { graphique: 'x', serie: 'x', valeur: 1 },
    { graphique: 'y', serie: 'y', valeur: 2 },
  ];
  assert.deepEqual(lireLigne('x:1,y:2'), xy);
  assert.deepEqual(lireLigne('x: 1, y: 2'), xy);
  assert.equal(lireLigne('1, y:2'), null);
});

test('an unnamed list may end with a comma (MakeCode)', () => {
  assert.deepEqual(lireLigne('21.5, 40,'), nu(21.5, 40));
  assert.deepEqual(lireLigne('21.5,40'), nu(21.5, 40));
  assert.equal(lireLigne('21.5 40'), null);
});

test('vittascience @Graph lines', () => {
  assert.deepEqual(lireLigne('@Graph:temp:21.5|hum:40|'), [
    { graphique: 'temp', serie: 'temp', valeur: 21.5 },
    { graphique: 'hum', serie: 'hum', valeur: 40 },
  ]);
  assert.deepEqual(lireLigne('@Graph:Température air:21.5|'), [
    { graphique: 'Température air', serie: 'Température air', valeur: 21.5 },
  ]);
  assert.deepEqual(lireLigne('@Graph:accel.x:0.1|accel.y:0.2|'), [
    { graphique: 'accel', serie: 'x', valeur: 0.1 },
    { graphique: 'accel', serie: 'y', valeur: 0.2 },
  ]);
  assert.deepEqual(lireLigne('@Graph:"":21.5|'), nu(21.5));
  assert.deepEqual(lireLigne('@Graph:21.5|40|'), nu(21.5, 40));
  assert.deepEqual(
    lireLigne('@Graph:bouton:True|led:false|').map((c) => c.valeur),
    [1, 0],
  );
  assert.ok(Number.isNaN(lireLigne('@Graph:temp:nan|')[0].valeur));
  assert.deepEqual(lireLigne('@Graph:temp:abc|hum:40|'), [
    { graphique: 'hum', serie: 'hum', valeur: 40 },
  ]);
  assert.equal(lireLigne('@Graph:'), null);
  assert.equal(lireLigne('@Graph:temp:abc|'), null);
  assert.equal(lireLigne('  @Graph:t:1|  ').length, 1);
  assert.equal(lireLigne('x @Graph:t:1|'), null);
});

// Each line must be rejected fast: an ambiguous number pattern once made a
// line of integer pairs ending in text take seconds (exponential backtracking).
test('lines of integer pairs ending in text are rejected fast', () => {
  // 24 pairs of 8 characters, the first name padded up to the 200 limit.
  const paires = 'a:65535 '.repeat(24);
  const lignes = [
    `${'a'.repeat(LONGUEUR_MAX_LIGNE - paires.length - 3)}${paires}fin`,
    `${Array.from({ length: 10 }, (_, i) => `a${i}:65535`).join(' ')} fin`,
    `${'a:1111111111 '.repeat(8)}x`,
    `${Array.from({ length: 8 }, (_, i) => `a${i}: 65535`).join(' ')} ok`,
    `${'a:1111111111, '.repeat(8)}x`,
    `@Graph:${'a:1111111111 '.repeat(12)}x`,
    `${'1111111111, '.repeat(12)}x`,
  ];
  assert.equal(lignes[0].length, LONGUEUR_MAX_LIGNE);
  for (const ligne of lignes) {
    const avant = performance.now();
    assert.equal(lireLigne(ligne), null, ligne);
    const duree = performance.now() - avant;
    assert.ok(duree < 50, `${duree.toFixed(0)} ms for ${ligne}`);
  }
});

test('the parts of a dotted @Graph name are trimmed', () => {
  assert.deepEqual(lireLigne('@Graph:Temp. air:21.5|'), [
    { graphique: 'Temp', serie: 'air', valeur: 21.5 },
  ]);
});

const col = (nom, valeur) => ({ graphique: nom, serie: nom, valeur });
const repere = (nom, valeur) => ({ ...col(nom, valeur), horsCourbe: true });

test('a line of names separated by semicolons is the head of a table', () => {
  assert.deepEqual(lireEntete('temps_s;reprise;temperature_c').noms, [
    'temps_s',
    'reprise',
    'temperature_c',
  ]);
  assert.deepEqual(lireEntete(' essai ; humidité (%) ').noms, ['essai', 'humidité (%)']);
  for (const texte of ['temperature', '1;2', 'a;', ';a', 'a;1', 'a; ;b', 'x'.repeat(200) + ';b']) {
    assert.equal(lireEntete(texte), null, texte);
  }
});

test('the time of a table: temps_s or temps_ms, before a measure', () => {
  assert.deepEqual(lireEntete('temps_ms;distance_mm').temps, { rang: 0, ms: 1 });
  assert.deepEqual(lireEntete('serie;temps_s;dedans_c').temps, { rang: 1, ms: 1000 });
  // The last column is the measure: a reaction time.
  assert.equal(lireEntete('essai;signal;temps_ms').temps, null);
  assert.equal(lireEntete('essai;passages;periode_s').temps, null);
});

test('a row: one graph per measure; the marks and the texts are not curves', () => {
  const entete = lireEntete('serie;mode;temps_s;angle;gauche_pct');
  assert.deepEqual(lireTableau('2;suivi;30;45;61.5', entete), {
    temps: 30000,
    valeurs: [
      repere('serie', 2),
      repere('mode', 'suivi'),
      repere('temps_s', 30),
      col('angle', 45),
      col('gauche_pct', 61.5),
    ],
  });
});

test('a row that is not of the table, or that has no measure, is text', () => {
  const entete = lireEntete('essai;lieu;niveau_db');
  for (const ligne of ['1;2', '1;2;3;4', 'bonjour', '1;cour;fort', '1;cour;', '1, 2, 3']) {
    assert.equal(lireTableau(ligne, entete), null, ligne);
  }
  assert.equal(lireTableau('1;cour;nan', entete).valeurs[2].valeur, NaN);
  assert.equal(lireTableau('1;cour;55', null), null);
});

test('a row without its time is not placed', () => {
  assert.equal(lireTableau('nan;12', lireEntete('temps_s;a')), null);
  assert.equal(lireTableau('x;12', lireEntete('temps_s;a')), null);
});

test('a named value with its unit: the unit goes with the name', () => {
  assert.deepEqual(lireLigne('Température : 21.5 °C'), [col('Température (°C)', 21.5)]);
  assert.deepEqual(lireLigne('Distance: 123 mm'), [col('Distance (mm)', 123)]);
  assert.deepEqual(lireLigne('Angle: 12.5°'), [col('Angle (°)', 12.5)]);
  assert.deepEqual(lireLigne('accel.x: 0.02 g'), [
    { graphique: 'accel (g)', serie: 'x', valeur: 0.02 },
  ]);
  assert.ok(Number.isNaN(lireLigne('Distance : nan mm')[0].valeur));
});

test('a unit written after the name, between parentheses', () => {
  assert.deepEqual(lireLigne('Température (°C) : 21.5'), [col('Température (°C)', 21.5)]);
  assert.deepEqual(lireLigne('Humidité (%): 40'), [col('Humidité (%)', 40)]);
});

test('a name may have several words, with or without a unit', () => {
  assert.deepEqual(lireLigne('Temps de réaction : 250 ms'), [col('Temps de réaction (ms)', 250)]);
  assert.deepEqual(lireLigne('Appuis sur A : 3'), [col('Appuis sur A', 3)]);
  assert.deepEqual(lireLigne("Humidité  de l'air: 40 %"), [col("Humidité de l'air (%)", 40)]);
});

test('several values with units on a line', () => {
  const attendu = [col('P (hPa)', 1013.2), col('T (°C)', 21.5)];
  for (const ligne of [
    'P : 1013.2 hPa  T : 21.5 °C',
    'P: 1013.2 hPa, T: 21.5°C',
    'P: 1013.2 hPa | T: 21.5 °C',
    'P: 1013.2 hPa ; T: 21.5 °C',
    'P: 1013.2 hPa - T: 21.5 °C',
  ]) {
    assert.deepEqual(lireLigne(ligne), attendu, ligne);
  }
  assert.deepEqual(lireLigne('x: 1 y: 2 z: 3 g'), [col('x', 1), col('y', 2), col('z (g)', 3)]);
});

test('a name that looks like a unit is a name', () => {
  assert.deepEqual(lireLigne('t: 1 s: 2'), [col('t', 1), col('s', 2)]);
  assert.deepEqual(lireLigne('t: 1 s : 2 mm'), [col('t', 1), col('s (mm)', 2)]);
});

test('a single number with its unit', () => {
  assert.deepEqual(lireLigne('21.5 °C'), [col('valeur (°C)', 21.5)]);
  assert.deepEqual(lireLigne('-40 dBm'), [col('valeur (dBm)', -40)]);
});

test('sentences and numbered names stay text', () => {
  for (const ligne of [
    'Il fait 21.5 °C, avec 40 % d’humidité.',
    'Tour 3 : 12 ms', // one graph per turn otherwise
    'Génération 4 : 12 cellules',
    'Mémoire libre : 1200 octets',
    'Distance : 12 mm, trop près',
    'Erreur : 5 essais',
    'Nom : A1',
    'Heure : 12:30',
    'Départ dans 5 s',
    '12 cases',
    '21.5 °C, 40 %',
    'état : info',
    ': 12 mm',
    'T: 21 °C 40',
  ]) {
    assert.equal(lireLigne(ligne), null, ligne);
  }
});

test('long lines with units are rejected fast', () => {
  for (const ligne of [
    `${'a: 1111 mm '.repeat(18)}!`,
    `${'mot '.repeat(49)}!`,
    `${'a b c: 1 s '.repeat(18)}!`,
    `${'a'.repeat(199)}!`,
    `a${' '.repeat(198)}!`,
    `a:${' '.repeat(197)}!`,
    `a: 1${' '.repeat(195)}!`,
  ]) {
    const avant = performance.now();
    assert.equal(lireLigne(ligne), null, ligne);
    const duree = performance.now() - avant;
    assert.ok(duree < 50, `${duree.toFixed(0)} ms for ${ligne}`);
  }
});
