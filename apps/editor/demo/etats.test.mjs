import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXTES_SIMULATEUR } from '../src/textes/simulateur.fr.mjs';
import { etatDe, messageDe, texteAffiche } from './etats.mjs';
import { TEXTES } from './textes.fr.mjs';

// The controller (simulateur.mjs), at each moment of a demo.
const moment = (change) => ({
  ...{ etat: 'pret', arretPossible: false, fin: null, probleme: null, attendReponse: false },
  ...change,
});
const CHARGEMENT = moment({ etat: 'chargement', arretPossible: true });
const MARCHE = moment({ etat: 'execution', arretPossible: true });

test('the states of a demo', () => {
  assert.equal(etatDe(moment({ etat: 'chargement' }), false), 'chargement', 'no program yet');
  assert.equal(etatDe(moment(), false), 'chargement', 'an engine, but no program yet');
  assert.equal(etatDe(CHARGEMENT, true), 'chargement');
  assert.equal(etatDe(MARCHE, true), 'marche');
  // A stopped engine takes a moment: the demo is stopped at once.
  assert.equal(etatDe(moment({ etat: 'chargement', fin: 'arret' }), true), 'arret');
  assert.equal(etatDe(moment({ fin: 'arret' }), true), 'arret');
  assert.equal(etatDe(moment({ fin: 'normale' }), true), 'fin');
  assert.equal(etatDe(moment({ fin: 'erreur' }), true), 'erreur');
});

test('the instruction follows the state', () => {
  const consigne = 'Garder le doigt sur A.';
  assert.equal(messageDe('marche', { consigne }), consigne);
  assert.equal(messageDe('marche', { consigne: '' }), TEXTES.etats.marche);
  assert.equal(messageDe('chargement', { consigne }), 'Chargement du simulateur…');
  assert.equal(messageDe('arret', { consigne }), 'Simulation arrêtée. Relancer pour continuer.');
  for (const etat of ['fin', 'erreur']) assert.match(messageDe(etat, { consigne }), /Relancer/);
  assert.equal(messageDe('marche', { consigne, attendReponse: true }), TEXTES.attendReponse);
});

test('the text of the program, without what is said for the editor', () => {
  const son = `${TEXTES_SIMULATEUR.simulateurSonCoupe}\n`;
  assert.equal(texteAffiche('', null), '');
  assert.equal(texteAffiche('21 °C\n', null), '21 °C\n');
  assert.equal(texteAffiche(son, null), '');
  assert.equal(texteAffiche(`do\n${son}re\n`, null), 'do\nre\n');
  // Which board it is, said by the library.
  const carte = '[STeaMi] Board V1c (read from the board config, revision 131)\n';
  assert.equal(texteAffiche(carte, null), '');
  assert.equal(texteAffiche(`a\n${carte}b\n`, null), 'a\nb\n');
  assert.equal(texteAffiche('[STeaMi] Slider: absent (J01)\n', null).length, 30);
  const trace = 'Traceback (most recent call last):\n  File "main.py", line 1\nNameError: a\n';
  assert.equal(texteAffiche('', trace), trace);
  assert.equal(texteAffiche('avant', trace), `avant\n${trace}`);
  assert.equal(texteAffiche('avant\n', trace), `avant\n${trace}`);
});

test('no text of the page names the console or the editor', () => {
  const tous = (v) => (typeof v === 'string' ? [v] : Object.values(v).flatMap(tous));
  for (const texte of tous(TEXTES)) {
    assert.doesNotMatch(texte, /console|éditeur|'/i, texte);
  }
});
