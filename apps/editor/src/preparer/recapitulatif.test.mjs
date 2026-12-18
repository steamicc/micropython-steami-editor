import assert from 'node:assert/strict';
import { test } from 'node:test';
import { celluleVersion, versCsv, versTexte } from './recapitulatif.mjs';

const v = (d, p, m) => ({ daplink: d, pile: p, micropython: m });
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
  'numero_serie;daplink_avant;daplink_apres;pile_avant;pile_apres;micropython_avant;micropython_apres;resultat;raison';

test('CSV: header, one row per board, null versions empty, CRLF', () => {
  const csv = versCsv([ligne({ avant: v('d1', '1.19', null), apres: v('d2', '1.20', 'm') })]);
  assert.equal(csv, `${ENTETE}\r\nA1;d1;d2;1.19;1.20;;m;prete;`);
  assert.equal(versCsv([]), ENTETE);
});

test('CSV quotes fields with ; " or newlines', () => {
  const csv = versCsv([
    ligne({ resultat: 'echec', raison: 'a;b' }),
    ligne({ numeroSerie: 'A2', resultat: 'echec', raison: 'dit "non"' }),
    ligne({ numeroSerie: 'A3', resultat: 'echec', raison: 'l1\nl2' }),
  ]);
  const rows = csv.split('\r\n');
  assert.equal(rows[1], 'A1;;;;;;;echec;"a;b"');
  assert.equal(rows[2], 'A2;;;;;;;echec;"dit ""non"""');
  assert.equal(rows[3], 'A3;;;;;;;echec;"l1\nl2"');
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
  assert.equal(t[0], 'A1 : prête');
  assert.equal(t[1], 'A2 : inachevée : pile radio');
  assert.equal(t[2], 'A3 : inachevée');
  assert.equal(t[3], 'A4 : à mettre de côté : USB cassé');
  assert.equal(t[4], 'A5 : échec : raison non précisée');
  assert.equal(t[5], 'A6 : en cours');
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
