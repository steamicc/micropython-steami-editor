// Le paquet sert plusieurs sites (wiki STeaMi, wikilab, éditeur) : aucun
// texte montré au lecteur ne nomme un site en particulier.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as paquet from './index.mjs';

function textes(valeur) {
  if (typeof valeur === 'string') return [valeur];
  if (valeur && typeof valeur === 'object' && !ArrayBuffer.isView(valeur)) {
    return Object.values(valeur).flatMap(textes);
  }
  return [];
}

test('aucun texte exporté ne parle du wiki', () => {
  const tous = Object.values(paquet).flatMap(textes);
  assert.ok(tous.length > 10);
  assert.deepEqual(
    tous.filter((t) => /wiki/i.test(t)),
    [],
  );
});

test('texteInstallation et traduireMessageCarte ne parlent pas du wiki', () => {
  assert.doesNotMatch(paquet.texteInstallation('v1.0.0', 'ancien'), /wiki/i);
  const traduits = Object.values(paquet)
    .flatMap(textes)
    .map((t) => paquet.traduireMessageCarte(t));
  assert.deepEqual(
    traduits.filter((t) => /wiki/i.test(t)),
    [],
  );
});
