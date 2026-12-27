// Tests de la logique du composant <Bloc>.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import { entreeDuBloc, fichierBloc, hauteurAffichee } from './logique.mjs';

const entree = { interfaces: 'c', texte: 'actualiser l’écran', page: 'p.md' };

test('entreeDuBloc : entrée du manifeste des blocs isolés', () => {
  assert.deepEqual(
    entreeDuBloc({ blocsIsoles: { display_steami_show: entree } }, 'display_steami_show'),
    entree,
  );
});

test('entreeDuBloc : type absent ou données vides → erreur qui dit de lancer le workflow', () => {
  for (const donnees of [undefined, {}, { blocsIsoles: {} }]) {
    assert.throws(
      () => entreeDuBloc(donnees, 'x_y'),
      /<Bloc type="x_y">.*lancer le workflow Blocs/,
    );
  }
});

test('fichierBloc : même règle que greffon/blocs.cjs', async () => {
  const { createRequire } = await import('node:module');
  const plugin = createRequire(import.meta.url)('../greffon/blocs.cjs');
  for (const type of ['display_steami_show', 'sensors_steami_humidity']) {
    assert.equal(fichierBloc(type), plugin.fichierBloc(type));
  }
});

test('hauteurAffichee : même échelle pour tous les blocs, texte à 0,7 em', () => {
  assert.equal(hauteurAffichee(16), '0.7em');
  assert.equal(hauteurAffichee(56), '2.45em');
  assert.equal(hauteurAffichee(40), '1.75em');
});
