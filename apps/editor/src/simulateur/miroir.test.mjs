import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { etatMiroir, miroirActif, texteArret, vueMiroir } from './miroir.mjs';

test('the mirror runs only while presenting, aimed at a connected board', () => {
  assert.equal(miroirActif({ presentation: true, cible: 'carte', connectee: true }), true);
  assert.equal(miroirActif({ presentation: false, cible: 'carte', connectee: true }), false);
  assert.equal(miroirActif({ presentation: true, cible: 'simulateur', connectee: true }), false);
  assert.equal(miroirActif({ presentation: true, cible: 'carte', connectee: false }), false);
});

test('without the mirror, no state', () => {
  for (const etatSimulateur of ['absent', 'chargement', 'pret', 'execution']) {
    assert.equal(etatMiroir({ actif: false, isolation: 'ok', etatSimulateur }), null);
  }
  assert.equal(etatMiroir({ actif: false, isolation: 'cadre', etatSimulateur: 'absent' }), null);
});

test('a page without isolation cannot follow the board', () => {
  for (const isolation of ['cadre', 'refusee']) {
    assert.equal(etatMiroir({ actif: true, isolation, etatSimulateur: 'absent' }), 'indisponible');
  }
});

test('an engine never loaded yet follows the next run', () => {
  for (const etatSimulateur of ['absent', 'chargement']) {
    assert.equal(etatMiroir({ actif: true, isolation: 'ok', etatSimulateur }), 'chargement');
  }
});

test('the reload after a run follows the board: the run waits for it', () => {
  assert.equal(
    etatMiroir({ actif: true, isolation: 'ok', etatSimulateur: 'chargement', dejaCharge: true }),
    'suit',
  );
});

test('a failed loading is told, loaded before or not', () => {
  for (const dejaCharge of [false, true]) {
    assert.equal(
      etatMiroir({
        actif: true,
        isolation: 'ok',
        etatSimulateur: 'absent',
        dejaCharge,
        echec: true,
      }),
      'echec',
    );
  }
  assert.equal(
    etatMiroir({ actif: true, isolation: 'cadre', etatSimulateur: 'absent', echec: true }),
    'indisponible',
  );
});

test('a ready engine, or one that runs, follows the board', () => {
  for (const etatSimulateur of ['pret', 'execution']) {
    assert.equal(etatMiroir({ actif: true, isolation: 'ok', etatSimulateur }), 'suit');
  }
});

test('the error of the simulator alone, in a line: the last one of its traceback', () => {
  const traceback =
    'Traceback (most recent call last):\n  File "main.py", line 1, in <module>\nImportError: no module named \'xyz\'\n';
  assert.equal(
    texteArret({ traceback, sortie: `avant\n${traceback}` }),
    TEXTES.miroirArret("ImportError: no module named 'xyz'"),
  );
});

test('an engine that broke has already said it stopped, in its output', () => {
  const ligne = TEXTES.simulateurArrete('worker error');
  assert.equal(texteArret({ traceback: null, sortie: `avant\n${ligne}\n` }), ligne);
});

test('without a word of the engine, the last line of its output', () => {
  assert.equal(
    texteArret({ traceback: null, sortie: 'avant\nperdu\n\n' }),
    TEXTES.miroirArret('perdu'),
  );
});

test('the legend only over a run that the mirror started', () => {
  assert.equal(vueMiroir({ etat: 'suit', carteTourne: true, parMiroir: true }), 'suit');
  assert.equal(vueMiroir({ etat: 'suit', carteTourne: false, parMiroir: false }), 'suit');
  // The board runs what the simulator did not get (its engine was loading).
  assert.equal(vueMiroir({ etat: 'suit', carteTourne: true, parMiroir: false }), 'prochain');
  for (const etat of ['chargement', 'echec', 'indisponible', null]) {
    assert.equal(vueMiroir({ etat, carteTourne: true, parMiroir: false }), etat);
  }
});
