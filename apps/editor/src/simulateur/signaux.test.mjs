import assert from 'node:assert/strict';
import test from 'node:test';
import { decrireSignal } from './signaux.mjs';

test('a PWM gives its frequency and its duty cycle', () => {
  assert.equal(
    decrireSignal({ broche: 'P10', frequence: 1000, rapport: 0.5 }),
    'P10 : PWM 1 kHz, 50 %',
  );
  assert.equal(
    decrireSignal({ broche: 'P10', frequence: 1500, rapport: 0.25 }),
    'P10 : PWM 1,5 kHz, 25 %',
  );
  assert.equal(decrireSignal({ broche: 'P0', frequence: 2, rapport: 0.5 }), 'P0 : PWM 2 Hz, 50 %');
  assert.equal(
    decrireSignal({ broche: 'P0', frequence: 440, rapport: 1 }),
    'P0 : PWM 440 Hz, 100 %',
  );
});

test('the frame of a servo gives the width of its pulse', () => {
  assert.equal(decrireSignal({ broche: 'P0', frequence: 50, rapport: 0.075 }), 'P0 : servo 1,5 ms');
  assert.equal(
    decrireSignal({ broche: 'P10', frequence: 50, rapport: 0.03 }),
    'P10 : servo 0,6 ms',
  );
  // Released: no pulse any more, a PWM at 0 %.
  assert.equal(decrireSignal({ broche: 'P10', frequence: 50, rapport: 0 }), 'P10 : PWM 50 Hz, 0 %');
});
