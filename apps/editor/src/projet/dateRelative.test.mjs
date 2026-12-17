import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateRelative } from './dateRelative.mjs';

const MAINTENANT = Date.UTC(2026, 11, 17, 12, 0, 0);
const il = (secondes) => dateRelative(MAINTENANT - secondes * 1000, MAINTENANT);

test('relative dates are in French', () => {
  assert.equal(il(5), 'à l’instant');
  assert.equal(il(-30), 'à l’instant', 'a clock slightly ahead');
  assert.equal(il(60), 'il y a 1 minute');
  assert.equal(il(5 * 60 + 20), 'il y a 5 minutes');
  assert.equal(il(3 * 3600), 'il y a 3 heures');
  assert.equal(il(24 * 3600), 'hier');
  assert.equal(il(2 * 24 * 3600), 'avant-hier');
  assert.equal(il(5 * 24 * 3600), 'il y a 5 jours');
  assert.equal(il(65 * 24 * 3600), 'il y a 2 mois');
  assert.equal(il(800 * 24 * 3600), 'il y a 2 ans');
});
