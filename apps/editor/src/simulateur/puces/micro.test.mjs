import assert from 'node:assert/strict';
import test from 'node:test';
import { amplitude, BUZZER_DB, creerMicro } from './micro.mjs';

function micro({ son = 60, frequenceSon = 440, claquement = -Infinity, sons = [] } = {}) {
  const reglages = { son, frequenceSon };
  return creerMicro({
    reglage: (nom) => reglages[nom],
    claquement: () => claquement,
    sons: () => sons,
  });
}

// What the driver reads, with its own formula: dB SPL from the mean square.
const dbSpl = (carre, volume) =>
  20 * Math.log10((Math.sqrt(carre) * Math.SQRT2) / 32768) - 20 * Math.log10(2 * volume) + 120;

test('the driver reads the level of the panel, whatever the volume', () => {
  for (const volume of [1, 5, 6]) {
    const carre = micro({ son: 65 }).carre(0, 100, volume);
    assert.ok(Math.abs(dbSpl(carre, volume) - 65) < 0.01, `volume ${volume}`);
  }
  assert.equal(micro().carre(0, 100, 0), 0);
  assert.equal(amplitude(140, 6), 32767);
});

test('the frequency is that of the loudest source: the buzzer while it sounds', () => {
  const m = micro({ son: 50, sons: [{ debut: 100, fin: 300, hz: 1000 }] });
  assert.equal(m.frequence(0, 32, 5), 440);
  assert.equal(m.frequence(150, 182, 5), 1000);
  assert.ok(dbSpl(m.carre(150, 182, 5), 5) > BUZZER_DB - 0.1);
  assert.equal(micro().frequence(0, 32, 0), -1);
});

test('a clap: loud during a few ms only', () => {
  const m = micro({ son: 40, claquement: 1000 });
  assert.ok(dbSpl(m.carre(1000, 1020, 5), 5) > 90);
  assert.ok(dbSpl(m.carre(900, 1000, 5), 5) < 41);
  assert.ok(m.crete(1000, 1020, 5) > 30000);
});

test('the samples: a sine of the level and the frequency of the panel', () => {
  const x = micro({ son: 80, frequenceSon: 500 }).echantillons(0, 512, 5);
  const a = amplitude(80, 5);
  assert.ok(Math.max(...x) <= Math.round(a) && Math.max(...x) > a * 0.99);
  let changements = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 !== x[i] < 0) changements++;
  // 512 samples: 32 ms, 16 periods of 500 Hz, 32 changes of sign.
  assert.ok(Math.abs(changements - 32) <= 1, `${changements}`);
});
