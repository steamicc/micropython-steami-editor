import assert from 'node:assert/strict';
import { test } from 'node:test';
import { celluleVersion, versCsv, versTexte } from './recapitulatif.mjs';

const v = (d, p, m, r = null) => ({ daplink: d, pile: p, micropython: m, revision: r });
const ligne = (o) => ({
  numeroSerie: 'A1',
  avant: v(null, null, null),
  apres: v(null, null, null),
  resultat: 'prete',
  raison: null,
  etape: null,
  ...o,
});
const ENTETE =
  'numero_serie;daplink_avant;daplink_apres;pile_avant;pile_apres;micropython_avant;micropython_apres;revision_avant;revision_apres;pilotes_avant;pilotes_apres;resultat;raison';

test('CSV: header, one row per board, null versions empty, CRLF', () => {
  const csv = versCsv([
    ligne({ avant: v('d1', '1.19', null, 'aucune'), apres: v('d2', '1.20', 'm', '131') }),
  ]);
  assert.equal(csv, `${ENTETE}\r\nA1;d1;d2;1.19;1.20;;m;aucune;131;;;prete;`);
  assert.equal(versCsv([]), ENTETE);
});

test('CSV quotes fields with ; " or newlines', () => {
  const csv = versCsv([
    ligne({ resultat: 'echec', raison: 'a;b' }),
    ligne({ numeroSerie: 'A2', resultat: 'echec', raison: 'dit "non"' }),
    ligne({ numeroSerie: 'A3', resultat: 'echec', raison: 'l1\nl2' }),
  ]);
  const rows = csv.split('\r\n');
  assert.equal(rows[1], 'A1;;;;;;;;;;;echec;"a;b"');
  assert.equal(rows[2], 'A2;;;;;;;;;;;echec;"dit ""non"""');
  assert.equal(rows[3], 'A3;;;;;;;;;;;echec;"l1\nl2"');
});

test('text: one line per board with the result in French', () => {
  const t = versTexte([
    ligne({ numeroSerie: 'A1' }),
    ligne({ numeroSerie: 'A2', resultat: 'inachevee', etape: 'pile' }),
    ligne({ numeroSerie: 'A3', resultat: 'inachevee' }),
    ligne({ numeroSerie: 'A4', resultat: 'a-mettre-de-cote', raison: 'USB cassé' }),
    ligne({ numeroSerie: 'A5', resultat: 'echec', raison: null }),
    ligne({ numeroSerie: 'A6', resultat: null, etape: 'daplink' }),
  ]).split('\n');
  assert.match(t[0], /^A1 : prête \(/);
  assert.match(t[1], /^A2 : inachevée : pile radio \(/);
  assert.match(t[2], /^A3 : inachevée \(/);
  assert.match(t[3], /^A4 : à mettre de côté : USB cassé \(/);
  assert.match(t[4], /^A5 : échec : raison non précisée \(/);
  assert.match(t[5], /^A6 : en cours \(/);
  // Each line ends with a line break.
  assert.equal(t.length, 7);
  assert.equal(t[6], '');
});

test('text: the versions before → after of each board (V1c test)', () => {
  const t = versTexte([
    ligne({
      avant: v('2026-11-29.5', '1.13.0', 'v0.50.0', 'aucune'),
      apres: v('2026-11-29.5', '1.20.0', 'v0.75.0', '131'),
    }),
  ]);
  assert.equal(
    t,
    'A1 : prête (DAPLink 2026-11-29.5 (inchangée), pile radio 1.13.0 → 1.20.0, MicroPython v0.50.0 → v0.75.0, révision aucune → 131, pilotes V1a/V1b —)\n',
  );
  assert.equal(versTexte([]), '');
});

test('a version installed again is « réinstallée », never « inchangée »; the CSV stays as it is (V1c test)', () => {
  const carte = ligne({
    avant: v('2026-11-29.5', '1.20.0', 'v0.75.0'),
    apres: v('2026-11-29.5', '1.20.0', 'v0.75.0'),
    installees: ['pile', 'micropython'],
  });
  assert.equal(celluleVersion(carte, 'daplink'), '2026-11-29.5 (inchangée)');
  assert.equal(celluleVersion(carte, 'pile'), '1.20.0 → 1.20.0 (réinstallée)');
  assert.equal(celluleVersion(carte, 'micropython'), 'v0.75.0 → v0.75.0 (réinstallée)');
  assert.match(versTexte([carte]), /pile radio 1\.20\.0 → 1\.20\.0 \(réinstallée\)/);
  assert.equal(
    versCsv([carte]),
    `${ENTETE}\r\nA1;2026-11-29.5;2026-11-29.5;1.20.0;1.20.0;v0.75.0;v0.75.0;;;;;prete;`,
  );
});

test('summary cell: changed, unchanged, unknown after the step, not reached', () => {
  const v = (avant, apres) => ({ daplink: avant, pile: null, micropython: null, ...apres });
  const prete = {
    resultat: 'prete',
    etape: null,
    avant: { daplink: '2026-11-25.3', pile: '1.20.0', micropython: null },
    apres: { daplink: '2026-11-29.5', pile: '1.20.0', micropython: 'v0.75.0' },
  };
  assert.equal(celluleVersion(prete, 'daplink'), '2026-11-25.3 → 2026-11-29.5');
  assert.equal(celluleVersion(prete, 'pile'), '1.20.0 (inchangée)');
  assert.equal(celluleVersion(prete, 'micropython'), '? → v0.75.0');
  const echec = {
    resultat: 'echec',
    etape: 'pile',
    avant: { daplink: '2026-11-29.5', pile: '1.13.0', micropython: 'v0.50.0' },
    apres: v('2026-11-29.5', {}),
  };
  assert.equal(celluleVersion(echec, 'daplink'), '2026-11-29.5 (inchangée)');
  assert.equal(celluleVersion(echec, 'pile'), '1.13.0 → ?');
  assert.equal(celluleVersion(echec, 'micropython'), 'v0.50.0 → ?');
  const inachevee = {
    resultat: 'inachevee',
    etape: 'daplink',
    avant: { daplink: '2026-11-25.3', pile: '1.20.0', micropython: 'v0.75.0' },
    apres: { daplink: null, pile: null, micropython: null },
  };
  assert.equal(celluleVersion(inachevee, 'daplink'), '2026-11-25.3 → ?');
  assert.equal(celluleVersion(inachevee, 'pile'), '1.20.0 → —');
  // In progress: the version found so far.
  assert.equal(celluleVersion({ ...inachevee, resultat: null }, 'pile'), '1.20.0');
});

test('ready with a note: said in the summary and in the CSV', () => {
  const carte = ligne({ raison: 'carte V1a ou V1b sans code de révision' });
  assert.match(versTexte([carte]), /^A1 : prête \(carte V1a ou V1b sans code de révision\) \(/);
  assert.match(versCsv([carte]), /;prete;carte V1a ou V1b sans code de révision$/);
});
