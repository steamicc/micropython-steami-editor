// Tests de la logique du composant <Blocs>.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ongletInitial,
  ongletVise,
  entreeDuManifeste,
  fichierBlocs,
  proprietesEssai,
  texteImage,
} from './logique.mjs';

test('ongletInitial : « Blocs » par défaut', () => {
  assert.equal(ongletInitial(''), 'blocs');
  assert.equal(ongletInitial('#autre-ancre'), 'blocs');
});

test('ongletInitial : #micropython ouvre l’onglet MicroPython', () => {
  assert.equal(ongletInitial('#micropython'), 'micropython');
});

test('ongletVise : flèches, Début et Fin naviguent en boucle sur les onglets', () => {
  assert.equal(ongletVise('ArrowRight', 0, 2), 1);
  assert.equal(ongletVise('ArrowRight', 1, 2), 0);
  assert.equal(ongletVise('ArrowLeft', 0, 2), 1);
  assert.equal(ongletVise('ArrowLeft', 1, 2), 0);
  assert.equal(ongletVise('Home', 1, 2), 0);
  assert.equal(ongletVise('End', 0, 2), 1);
  assert.equal(ongletVise('Enter', 0, 2), null);
  assert.equal(ongletVise('ArrowRight', 0, 0), null);
});

test('entreeDuManifeste : renvoie l’entrée et le code du sample', () => {
  const donnees = { manifeste: { 'a/b': { page: 'p' } }, codes: { 'a/b': 'print(1)\n' } };
  assert.deepEqual(entreeDuManifeste(donnees, 'a/b'), { page: 'p', code: 'print(1)\n' });
});

test('entreeDuManifeste : un nom absent lève une erreur claire', () => {
  assert.throws(
    () => entreeDuManifeste({ manifeste: {}, codes: {} }, 'a/inconnu'),
    /<Blocs sample="a\/inconnu">.*static\/blocs\/blocs\.json/,
  );
  assert.throws(() => entreeDuManifeste(undefined, 'a/inconnu'), /a\/inconnu/);
});

test('texteImage : altMakecode décrit seulement l’image de MakeCode', () => {
  const textes = { alt: 'répéter', altMakecode: 'quand A est pressé' };
  assert.equal(texteImage(textes, true), 'quand A est pressé');
  assert.equal(texteImage(textes, false), 'répéter');
});

test('texteImage : sans altMakecode, alt vaut pour les deux images', () => {
  assert.equal(texteImage({ alt: 'répéter' }, true), 'répéter');
  assert.equal(texteImage({ alt: 'répéter', altMakecode: '' }, true), 'répéter');
});

test('fichierBlocs : la même règle est dans plugins/blocs de chaque site', () => {
  assert.equal(fichierBlocs('carte/version'), 'carte__version');
  assert.equal(fichierBlocs('io/compteur-de-tapes'), 'io__compteur-de-tapes');
});

test('proprietesEssai : id, code régénéré et lien vers l’éditeur de blocs', () => {
  assert.deepEqual(proprietesEssai('carte/version', 'print(1)\n'), {
    id: 'blocs/carte/version',
    code: 'print(1)\n',
    vittascience: 'blocs',
    exemple: 'carte/version',
    confirmation: undefined,
  });
});

test('proprietesEssai : la confirmation est transmise à EssayerMicroPython', () => {
  const texte = 'Efface puis écrit le fichier du disque USB';
  assert.equal(proprietesEssai('stockage/usb', 'x', texte).confirmation, texte);
});

test('proprietesEssai : une confirmation vide équivaut à aucune', () => {
  assert.equal(proprietesEssai('stockage/usb', 'x', '').confirmation, undefined);
});
