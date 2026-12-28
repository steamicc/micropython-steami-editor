import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES, noteDe, peutInstaller } from './logique.mjs';

test('la phrase suit la carte, son programme et ses modules', () => {
  const note = (connectee, actif, nombre) => noteDe({ connectee, actif, nombre });
  assert.equal(note(false, null, 0), TEXTES.sansCarte);
  assert.equal(note(true, null, 0), TEXTES.recherche);
  assert.equal(note(true, false, 0), TEXTES.sansProgramme);
  assert.equal(note(true, true, 0), TEXTES.aucunModule);
  assert.equal(note(true, true, 3), null);
  assert.equal(note(true, false, 3), TEXTES.arrete);
});

test('installer est proposé seulement quand aucun programme ne parle aux modules', () => {
  assert.equal(peutInstaller({ connectee: true, actif: false }), true);
  assert.equal(peutInstaller({ connectee: true, actif: null }), false);
  assert.equal(peutInstaller({ connectee: true, actif: true }), false);
  assert.equal(peutInstaller({ connectee: false, actif: false }), false);
});
