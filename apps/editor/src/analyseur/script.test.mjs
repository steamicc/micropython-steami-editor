import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ATTENTE_FRONT_S,
  BROCHES_PORT_A,
  ECHANTILLONS,
  ECHANTILLONS_DEFAUT,
  FREQUENCES,
  FREQUENCE_DEFAUT,
  scriptCapture,
} from './script.mjs';

const base = { broches: ['P1'], frequence: 100000, echantillons: 10000, declenchement: null };

test('the constants match the plan', () => {
  assert.deepEqual(
    BROCHES_PORT_A.map((b) => [b.nom, b.bit]),
    [
      ['P1', 5],
      ['P3', 2],
      ['P4', 4],
      ['P5', 7],
      ['P7', 9],
      ['P8', 15],
      ['P10', 6],
      ['P11', 8],
    ],
  );
  assert.deepEqual(FREQUENCES, [1000, 10000, 100000, 1000000]);
  assert.equal(FREQUENCE_DEFAUT, 100000);
  assert.deepEqual(ECHANTILLONS, [2000, 5000, 10000, 20000]);
  assert.equal(ECHANTILLONS_DEFAUT, 10000);
  assert.equal(ATTENTE_FRONT_S, 10);
});

test('the script uses the registers and values of the reference capture', () => {
  const s = scriptCapture(base);
  for (const v of ['0x40020480', '0x40020834', '0x19', '0x48000010', '0x40012C00']) {
    assert.ok(s.includes(v), v);
  }
  assert.match(s, /machine\.freq\(\)\[0\] \/\/ 100000\b/);
  assert.match(s, /mem32\[ARR\] = per - 1/);
  assert.ok(!s.includes('64000000'));
  assert.match(s, /while mem32\[CNDTR\]:/);
  assert.match(s, /bytearray\(2 \* n\)/);
  assert.match(s, /n = 10000\b/);
});

test('the frequency is taken from the options', () => {
  assert.match(scriptCapture({ ...base, frequence: 1000 }), /machine\.freq\(\)\[0\] \/\/ 1000\b/);
});

test('only the chosen pins are set as inputs', () => {
  const s = scriptCapture({ ...base, broches: ['P11', 'P1'] });
  assert.deepEqual(s.match(/Pin\('P\d+', Pin\.IN(, Pin\.PULL_UP)?\)/g), [
    "Pin('P11', Pin.IN, Pin.PULL_UP)",
    "Pin('P1', Pin.IN)",
  ]);
});

test('the button pins keep their pull-up, the others have no pull', () => {
  const s = scriptCapture({ ...base, broches: ['P5', 'P1', 'P11'] });
  assert.ok(s.includes("Pin('P5', Pin.IN, Pin.PULL_UP)"));
  assert.ok(s.includes("Pin('P11', Pin.IN, Pin.PULL_UP)"));
  assert.ok(s.includes("Pin('P1', Pin.IN)"));
  assert.ok(!s.includes("Pin('P1', Pin.IN, Pin.PULL_UP)"));
});

test('the nibble bits follow the order of the pins', () => {
  const s = scriptCapture({ ...base, broches: ['P1', 'P11'] });
  assert.ok(s.includes('((s >> 5) & 1)'), 'P1 -> bit 0 of the nibble');
  assert.ok(s.includes('(((s >> 8) & 1) << 1)'), 'P11 -> bit 1 of the nibble');
  const s4 = scriptCapture({ ...base, broches: ['P8', 'P3', 'P7', 'P10'] });
  assert.ok(s4.includes('((s >> 15) & 1)'));
  assert.ok(s4.includes('(((s >> 2) & 1) << 1)'));
  assert.ok(s4.includes('(((s >> 9) & 1) << 2)'));
  assert.ok(s4.includes('(((s >> 6) & 1) << 3)'));
});

test('a trigger waits on its bit and level for at most ATTENTE_FRONT_S s', () => {
  const s = scriptCapture({
    ...base,
    broches: ['P1', 'P3'],
    declenchement: { broche: 'P3', niveau: 0 },
  });
  assert.ok(s.includes('@micropython.viper\ndef _la_wait('));
  assert.ok(s.includes('if ((idr[0] >> 2) & 1) == 0:'));
  assert.ok(s.includes(`>= ${ATTENTE_FRONT_S * 1000}:`));
  assert.ok(s.includes("print('LA:AUCUN_FRONT')"));
  const haut = scriptCapture({ ...base, declenchement: { broche: 'P1', niveau: 1 } });
  assert.ok(haut.includes('if ((idr[0] >> 5) & 1) == 1:'));
});

test('without trigger there is no wait and the timer starts at once', () => {
  const s = scriptCapture(base);
  assert.ok(!s.includes('_la_wait'));
  assert.ok(!s.includes('LA:AUCUN_FRONT'));
  assert.match(s, /mem32\[CR1\] = 1\b/);
});

test('the script prints the output protocol', () => {
  const s = scriptCapture(base);
  assert.ok(s.includes("print('LA:DEBUT', n, flags)"));
  assert.ok(s.includes("print('LA:FIN')"));
  assert.ok(s.includes("print('LA:ERREUR_DMA', flags)"));
  assert.ok(s.includes('3072'));
  assert.ok(s.includes('binascii.b2a_base64'));
});

test('the script leaves nothing at the global level', () => {
  const s = scriptCapture({ ...base, declenchement: { broche: 'P1', niveau: 0 } });
  assert.ok(s.includes('del _la_run, _la_pack, _la_wait'));
  assert.ok(scriptCapture(base).includes('del _la_run, _la_pack\n'));
  assert.ok(s.includes('gc.collect()'));
});

test('invalid options are refused', () => {
  const refus = [
    { broches: [] },
    { broches: ['P1', 'P3', 'P4', 'P5', 'P7'] },
    { broches: ['P0'] },
    { broches: ['P1', 'P1'] },
    { broches: 'P1' },
    { frequence: 2000 },
    { echantillons: 3000 },
    { declenchement: { broche: 'P3', niveau: 0 } },
    { declenchement: { broche: 'P1', niveau: 2 } },
  ];
  for (const r of refus) {
    assert.throws(() => scriptCapture({ ...base, ...r }), RangeError, JSON.stringify(r));
  }
});

test('the finally clears EN before resetting the DMA channel', () => {
  const s = scriptCapture({ ...base, declenchement: { broche: 'P1', niveau: 0 } });
  const fin = s.slice(s.indexOf('    finally:'));
  const en = fin.indexOf('mem32[CCR] &= ~1');
  assert.ok(en > 0, 'EN cleared in the finally');
  assert.ok(fin.indexOf('mem32[CCR] = 0', en) > en, 'CCR written to 0 after EN is cleared');
});
