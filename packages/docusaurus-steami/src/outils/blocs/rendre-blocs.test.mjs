// Normalisation des SVG des blocs isolés (copie de celle de render-blocks.mjs).
// Le rendu dans le navigateur s'essaie en local (generer.sh).
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliser } from './rendre-blocs.mjs';

test('normaliser : ids renommés dans l’ordre d’apparition, références suivies, aria-label retirés', () => {
  const svg =
    '<g data-id="x9"><clipPath id="k2"/><rect clip-path="url(#k2)" aria-label="Son"/>' +
    '<use xlink:href="#k2"/><use href="#ailleurs"/><g id="x9"/></g>';
  assert.equal(
    normaliser(svg),
    '<g data-id="b1"><clipPath id="b2"/><rect clip-path="url(#b2)"/>' +
      '<use xlink:href="#b2"/><use href="#ailleurs"/><g id="b1"/></g>',
  );
});
