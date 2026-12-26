// Tests de l'étape de confirmation avant un téléversement ou un essai qui
// modifie la carte de façon durable (partagée par EssayerExemple et
// EssayerMicroPython). Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ETAPE_CONFIRMATION,
  ETAPE_PRET,
  LIBELLES_CONFIRMATION,
  TITRE_CONFIRMATION,
  clicTeleverser,
  reponseConfirmation,
  suiteReponse,
} from './confirmation.mjs';

test('libellés des boutons : « Lancer quand même » puis « Annuler »', () => {
  assert.deepEqual(LIBELLES_CONFIRMATION, [
    ['oui', 'Lancer quand même'],
    ['non', 'Annuler'],
  ]);
  assert.equal(TITRE_CONFIRMATION, 'Ce programme modifie la carte de façon durable.');
});

test('sans confirmation : le clic téléverse tout de suite, comme avant', () => {
  for (const confirmation of [undefined, null, '']) {
    assert.deepEqual(clicTeleverser(confirmation), { etape: ETAPE_PRET, televerser: true });
  }
});

test('avec confirmation : le clic ouvre la question et ne téléverse pas', () => {
  assert.deepEqual(clicTeleverser('Écrit dans le fichier du disque USB.'), {
    etape: ETAPE_CONFIRMATION,
    televerser: false,
  });
});

test('« Lancer quand même » téléverse et referme la question', () => {
  assert.deepEqual(reponseConfirmation('oui'), { etape: ETAPE_PRET, televerser: true });
});

test("« Annuler » laisse l'état prêt, sans téléversement", () => {
  assert.deepEqual(reponseConfirmation('non'), { etape: ETAPE_PRET, televerser: false });
});

test("une réponse inattendue n'équivaut jamais à un accord", () => {
  for (const reponse of [undefined, null, '', 'peut-être', true]) {
    assert.deepEqual(reponseConfirmation(reponse), { etape: ETAPE_PRET, televerser: false });
  }
});

test('suiteReponse : « Lancer quand même » avec une carte libre téléverse', () => {
  assert.deepEqual(suiteReponse('oui', true), {
    etape: ETAPE_PRET,
    televerser: true,
    focaliserBouton: false,
  });
});

test('suiteReponse : « Annuler » ne téléverse pas et rend le focus au bouton', () => {
  assert.deepEqual(suiteReponse('non', true), {
    etape: ETAPE_PRET,
    televerser: false,
    focaliserBouton: true,
  });
});

test('suiteReponse : carte prise pendant la question, rien ne part, focus rendu', () => {
  assert.deepEqual(suiteReponse('oui', false), {
    etape: ETAPE_PRET,
    televerser: false,
    focaliserBouton: true,
  });
});
