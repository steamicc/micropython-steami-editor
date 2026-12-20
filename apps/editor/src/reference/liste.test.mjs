import assert from 'node:assert/strict';
import test from 'node:test';
import { etatEssai } from './etatEssai.mjs';
import { RANGS, listeMontree } from './liste.mjs';

const option = (label, boost, sortText) => ({ label, boost, sortText });
const montrer = (mot, ...options) =>
  listeMontree({ from: 0, options }, etatEssai(`${mot}|`))?.options.map((o) => o.label) ?? null;

test('the ranks go from the last to the first', () => {
  const [cartes, autres, modules] = RANGS.A_IMPORTER;
  const suite = [modules, autres, cartes, ...Object.values(RANGS).slice(1)];
  assert.deepEqual(
    suite,
    suite.toSorted((a, b) => a - b),
  );
  assert.equal(new Set(suite).size, suite.length);
});

test('only what starts with the letters typed, whatever their case', () => {
  assert.deepEqual(montrer('re', option('result', 0), option('RED', 0), option('tone', 0)), [
    'result',
    'RED',
  ]);
  assert.equal(montrer('z', option('tone', 0)), null);
  assert.equal(listeMontree(null, etatEssai('x|')), null);
});

test('an expected value is above a name with the right case, a word typed whole above all', () => {
  const nom = option('result', RANGS.NOM_DU_PROGRAMME);
  const valeur = option('RED', RANGS.VALEUR_ATTENDUE);
  assert.deepEqual(montrer('re', nom, valeur), ['RED', 'result']);
  assert.deepEqual(montrer('re', valeur, option('re', RANGS.MOT_ENTIER)), ['re', 'RED']);
  // Typed whole, without a rank of its own: above the longer names of the same case.
  assert.deepEqual(montrer('len', option('len_max', RANGS.NOM_DU_PROGRAMME), option('len', 0)), [
    'len',
    'len_max',
  ]);
});

test('the same rank: the place, then the name ; the same option twice is shown once', () => {
  assert.deepEqual(montrer('', option('b', 0, '0000'), option('a', 0, '0001')), ['b', 'a']);
  assert.deepEqual(montrer('', option('b', 0), option('a', 0), option('a', 0)), ['a', 'b']);
});
