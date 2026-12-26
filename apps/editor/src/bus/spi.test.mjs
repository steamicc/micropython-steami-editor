// The captures were taken on real boards, with MicroPython and nothing on the connector: MISO
// floats. Each one holds the settings of the SPI and the bytes that the program sent and received.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decoderSpi } from './spi.mjs';
import mode0 from './captures/spi-mode0-v1c.json' with { type: 'json' };
import mode1 from './captures/spi-mode1-v1c.json' with { type: 'json' };
import mode2 from './captures/spi-mode2-v1c.json' with { type: 'json' };
import mode3 from './captures/spi-mode3-v1c.json' with { type: 'json' };
import ligne from './captures/spi-ligne-v1c.json' with { type: 'json' };
import deux from './captures/spi-deux-v1c.json' with { type: 'json' };
import sansCs from './captures/spi-sans-cs-v1c.json' with { type: 'json' };
import unParUn from './captures/spi-un-par-un-v1c.json' with { type: 'json' };
import csSeul from './captures/spi-cs-seul-v1c.json' with { type: 'json' };
import lsb from './captures/spi-lsb-v1c.json' with { type: 'json' };
import a4MHz from './captures/spi-4mhz-v1c.json' with { type: 'json' };
import a8MHz from './captures/spi-8mhz-v1c.json' with { type: 'json' };
import ferme from './captures/spi-ferme-v1c.json' with { type: 'json' };
import micro from './captures/spi-micro-v1b.json' with { type: 'json' };
import a2MHz from './captures/spi-2mhz-v1c.json' with { type: 'json' };

const SCK = 1;
const CS = 8;

const decoder = (capture, reglage = capture.reglage) => decoderSpi(capture, { reglage });
const hexa = (octets) => Buffer.from(octets).toString('hex');
const lus = (echanges) =>
  echanges.map(({ parties: [p] }) => [hexa(p.envoyes), hexa(p.recus)].join('/'));
const etats = (echanges) => echanges.map((e) => [e.selection, e.coupe, e.douteux ?? false]);
const SUR = [true, false, false];
const longueur = (suites) => suites.reduce((somme, [, n]) => somme + n, 0);

test('the bytes of the four modes', () => {
  for (const capture of [mode0, mode1, mode2, mode3]) {
    const echanges = decoder(capture);
    assert.deepEqual(lus(echanges), [`${capture.envoyes}/${capture.recus}`]);
    assert.deepEqual(etats(echanges), [SUR]);
  }
});

test('the shape of an exchange, with the place of each byte', () => {
  const [e] = decoder(mode0);
  assert.deepEqual([e.bus, e.origine, e.parties.length], ['SPIEXT', 'mesure', 1]);
  assert.equal(e.parties[0].sens, 'double');
  assert.deepEqual(e.reglage, mode0.reglage);
  // From the selection to its end: P16 falls after 160 points.
  assert.equal(e.debut, 40);
  const { reperes } = e.parties[0];
  assert.equal(reperes.length, 6);
  reperes.forEach(([de, a], i) => {
    assert.ok(de >= e.debut && a <= e.fin && de < a);
    if (i) assert.ok(de >= reperes[i - 1][1]);
  });
});

test('the selection low during the whole capture: the line of the exchange alone', () => {
  const echanges = decoder(ligne);
  assert.deepEqual(lus(echanges), [`${ligne.envoyes}/${ligne.recus}`]);
  assert.deepEqual(etats(echanges), [SUR]);
  assert.equal(echanges[0].debut, echanges[0].parties[0].reperes[0][0]);
});

test('one exchange per selection', () => {
  const echanges = decoder(deux);
  assert.equal(echanges.map((e) => hexa(e.parties[0].envoyes)).join(), deux.envoyes);
  assert.deepEqual(etats(echanges), [SUR, SUR]);
});

test('without the selection, one exchange per transfer', () => {
  const echanges = decoder(sansCs);
  assert.equal(echanges.map((e) => hexa(e.parties[0].envoyes)).join(), sansCs.envoyes);
  assert.deepEqual(etats(echanges), [
    [false, false, false],
    [false, false, false],
  ]);
});

test('a silence does not cut a selection', () => {
  const echanges = decoder(unParUn);
  assert.deepEqual(
    echanges.map((e) => hexa(e.parties[0].envoyes)),
    [unParUn.envoyes],
  );
});

test('a selection without any clock is no exchange', () => assert.deepEqual(decoder(csSeul), []));

test('the lightest bit first', () => {
  const [e] = decoder(lsb);
  assert.equal(hexa(e.parties[0].envoyes), lsb.envoyes);
});

// The levels of a capture, one per point, and back.
const points = ({ suites }) => suites.flatMap(([niveau, n]) => Array(n).fill(niveau));
function enCapture(niveaux, plus) {
  const suites = [];
  for (const niveau of niveaux) {
    if (suites.at(-1)?.[0] === niveau) suites.at(-1)[1]++;
    else suites.push([niveau, 1]);
  }
  return { ...plus, points: niveaux.length, suites };
}

test('an edge of the clock outside a selection is not a bit', () => {
  // As when the program sets up mode 3 while nothing is selected: the clock goes to its idle
  // level, and leaves it and comes back.
  const niveaux = points(mode3);
  const avant = [CS, CS | SCK, CS, CS | SCK].flatMap((niveau) => Array(10).fill(niveau));
  const capture = enCapture([...avant, ...niveaux], mode3);
  assert.deepEqual(lus(decoder(capture)), [`${mode3.envoyes}/${mode3.recus}`]);
});

test('without the selection, the clock that goes to its idle level is not a bit', () => {
  for (const capture of [mode2, mode3]) {
    const niveaux = points(capture).map((niveau) => niveau | CS);
    const avant = Array(200).fill(CS);
    const echanges = decoder(enCapture([...avant, ...niveaux], capture));
    assert.deepEqual(lus(echanges), [`${capture.envoyes}/${capture.recus}`]);
  }
});

test('a clock over half the sampling gives no byte', () => {
  for (const capture of [a4MHz, a8MHz]) {
    const echanges = decoder(capture);
    assert.deepEqual(etats(echanges), [[true, false, true]]);
    assert.equal(echanges[0].raison, 'rapide');
    assert.deepEqual(lus(echanges), ['/']);
  }
});

test('a clock at half the sampling is read', () => {
  const [e] = decoder(a2MHz);
  assert.equal(hexa(e.parties[0].envoyes), a2MHz.envoyes);
});

test('a number of bits that makes no whole bytes is doubtful', () => {
  // The end of the selection comes in the middle of the sixth byte.
  const [e] = decoder(mode0);
  const coupure = e.parties[0].reperes[5][0] * 4 + 8;
  const niveaux = points(mode0).map((niveau, i) => (i < coupure ? niveau : niveau | CS));
  const echanges = decoder(enCapture(niveaux, mode0));
  assert.deepEqual(etats(echanges), [[true, false, true]]);
  assert.equal(echanges[0].raison, 'bits');
  assert.deepEqual(lus(echanges), ['/']);
});

test('a transfer cut by the end of the memory keeps its whole bytes', () => {
  const [e] = decoder(mode0);
  const coupure = e.parties[0].reperes[3][0] * 4 + 8;
  for (const sansSelection of [false, true]) {
    const niveaux = points(mode0)
      .slice(0, coupure)
      .map((niveau) => (sansSelection ? niveau | CS : niveau));
    const echanges = decoder(enCapture(niveaux, { ...mode0, pleine: true }));
    assert.deepEqual(etats(echanges), [[!sansSelection, true, false]]);
    assert.deepEqual(lus(echanges), ['535465/000000']);
    assert.equal(echanges[0].parties[0].reperes.length, 3);
    assert.equal(echanges[0].fin, niveaux.length / 4);
  }
});

test('a full memory after the end of an exchange does not cut it', () => {
  for (const capture of [mode0, sansCs]) {
    const pleine = { ...capture, pleine: true };
    assert.ok(decoder(pleine).every((e) => !e.coupe));
    assert.equal(longueur(pleine.suites), capture.points);
  }
});

test('without the settings, no byte', () => {
  const echanges = decoder(ferme);
  assert.equal(ferme.reglage, null);
  assert.deepEqual(etats(echanges), [[true, false, true]]);
  assert.equal(echanges[0].raison, 'reglage');
  assert.deepEqual(lus(echanges), ['/']);
  assert.deepEqual(echanges[0].parties[0].reperes, []);
  assert.ok(echanges[0].debut < echanges[0].fin);
  assert.equal(decoder(mode0, null)[0].douteux, true);
});

test('without the settings nor the selection, the transfers are still told apart', () => {
  assert.equal(decoder(sansCs, null).length, 2);
  assert.equal(decoder(csSeul, null).length, 0);
});

test('a clock too fast, without the selection', () => {
  const niveaux = points(a8MHz).map((niveau) => niveau | CS);
  const echanges = decoder(enCapture(niveaux, a8MHz));
  assert.deepEqual(etats(echanges), [[false, false, true]]);
  assert.equal(echanges[0].raison, 'rapide');
});

const HORS = [false, false, false];
const changer = (capture, change, plus = {}) =>
  enCapture(change(points(capture)), { ...capture, ...plus });

test('a clock too fast, a selection alone is no exchange', () => {
  const reglage = a4MHz.reglage;
  for (const suites of [
    [
      [CS, 40],
      [0, 40],
      [CS, 40],
    ],
    [[0, 40]],
    // The set-up edge of the clock alone.
    [
      [0, 40],
      [SCK, 40],
    ],
  ]) {
    assert.deepEqual(decoderSpi({ frequence: 4e6, suites }, { reglage }), []);
  }
});

test('an inverted selection: the transfer is still told, without selection', () => {
  const capture = changer(mode0, (n) => n.map((niveau) => niveau ^ CS));
  const echanges = decoder(capture);
  assert.deepEqual(lus(echanges), [`${mode0.envoyes}/${mode0.recus}`]);
  assert.deepEqual(etats(echanges), [HORS]);
});

test('a selection low for a moment does not hide the other transfers', () => {
  const avant = changer(sansCs, (n) => [...Array(100).fill(0), ...n]);
  const echanges = decoder(avant);
  assert.equal(echanges.map((e) => hexa(e.parties[0].envoyes)).join(), sansCs.envoyes);
  assert.deepEqual(etats(echanges), [HORS, HORS]);
  const apres = changer(mode0, (n) => [...n, ...n.map((niveau) => niveau | CS)]);
  assert.deepEqual(etats(decoder(apres)), [SUR, HORS]);
  // Without the settings too.
  assert.deepEqual(
    decoder(apres, null).map((e) => e.selection),
    [true, false],
  );
});

test('a selection that rises for one point does not cut a transfer', () => {
  const [e] = decoder(mode0);
  for (const octet of [2, 3]) {
    const point = e.parties[0].reperes[octet][0] * 4 + (octet === 2 ? 8 : -1);
    const capture = changer(mode0, (n) => n.map((v, i) => (i === point ? v | CS : v)), {
      pleine: true,
    });
    assert.deepEqual(lus(decoder(capture)), [`${mode0.envoyes}/${mode0.recus}`]);
  }
});

// The first point of each pulse of the clock of mode 0.
const fronts = (niveaux) =>
  niveaux.flatMap((niveau, i) => (i && niveau & ~niveaux[i - 1] & SCK ? [i] : []));
// Mode 0, cut in its last byte by the end of the memory, with one change of its signal.
const coupee = (change) =>
  changer(
    mode0,
    (n) => {
      const coupure = fronts(n)[43];
      change(n, fronts(n));
      return n.slice(0, coupure);
    },
    { pleine: true },
  );

test('a glitch of the clock gives no byte, even when the end is missing', () => {
  const changements = [
    // In the silence before the first byte.
    (n, f) => (n[f[0] - 10] ^= SCK),
    // Between two pulses of a byte, that become a longer one.
    (n, f) => n.fill(n[f[10]], f[10] + 2, f[11]),
    // A pulse that is lost in the middle of a byte, then at its end.
    (n, f) => n.fill(n[f[11] - 1], f[11], f[11] + 2),
    (n, f) => n.fill(n[f[15] - 1], f[15], f[15] + 2),
    // The first pulse of a byte, among bytes sent with no pause.
    (n, f) => n.fill(n[f[16] - 1], f[16], f[16] + 2),
  ];
  for (const change of changements) {
    const echanges = decoder(coupee(change));
    assert.deepEqual(etats(echanges), [[true, true, true]], String(change));
    assert.equal(echanges[0].raison, 'signal');
    assert.deepEqual(lus(echanges), ['/']);
  }
});

test('a pulse lost and another one added do not pass', () => {
  const capture = changer(mode0, (n) => {
    const f = fronts(n);
    n.fill(n[f[11] - 1], f[11], f[11] + 2);
    n[f[0] - 10] ^= SCK;
    return n;
  });
  assert.equal(decoder(capture)[0].raison, 'signal');
});

test('settings changed after the transfer give no byte', () => {
  // As when a line in mode 0 then sets mode 3 up, the selection still low.
  const capture = changer(mode0, (n) => {
    const bas = n.map((niveau) => niveau & ~CS);
    return [...bas, ...Array(80).fill(bas.at(-1) | SCK)];
  });
  const echanges = decoder(capture, { ...mode0.reglage, polarite: 1, phase: 1 });
  assert.deepEqual(lus(echanges), ['/']);
  assert.equal(echanges[0].douteux, true);
});

test('a full memory, the clock going to its idle level alone is no exchange', () => {
  const suites = [
    [0, 50],
    [SCK, 500],
  ];
  const reglage = { ...mode3.reglage };
  assert.deepEqual(decoderSpi({ frequence: 4e6, suites, pleine: true }, { reglage }), []);
});

test('a slow clock without settings nor selection is one transfer', () => {
  // SoftSPI at 10 kHz: 50 µs for each half period.
  const suites = [[CS, 200]];
  for (let i = 0; i < 8; i++) suites.push([CS | SCK, 200], [CS, 200]);
  const echanges = decoderSpi({ frequence: 4e6, suites }, { reglage: null });
  assert.equal(echanges.length, 1);
  assert.equal(echanges[0].raison, 'reglage');
});

// The levels with P16 high from the clock edge a to the clock edge b.
const deselectionne = (niveaux, a, b) => {
  const f = niveaux.flatMap((v, i) => (i && (v ^ niveaux[i - 1]) & SCK ? [i] : []));
  return niveaux.map((v, i) => (i >= f[a] && i < f[b] ? v | CS : v));
};

test('a selection that rises for a while is heard, whatever the other lines do', () => {
  // At 2 MHz nearly every run of the four lines lasts one point.
  for (const [a, b] of [
    [4, 12],
    [20, 28],
  ]) {
    const echanges = decoder(changer(a2MHz, (n) => deselectionne(n, a, b)));
    assert.ok(echanges.length && echanges.every((e) => e.douteux && e.raison === 'bits'));
  }
});

// Mode 0 with one more period of the clock of wait before the byte of this rank.
const retarde = (niveaux, rang) => {
  const i = fronts(niveaux)[8 * rang];
  return [...niveaux.slice(0, i), ...Array(4).fill(niveaux[i - 1]), ...niveaux.slice(i)];
};

test('a byte that waits one period of the clock does not spoil a whole exchange', () => {
  for (const rang of [1, 2, 5]) {
    const echanges = decoder(changer(mode0, (n) => retarde(n, rang)));
    assert.deepEqual(lus(echanges), [`${mode0.envoyes}/${mode0.recus}`]);
    assert.deepEqual(etats(echanges), [SUR]);
  }
});

test('a pulse lost at the start of the second byte, in a short cut transfer', () => {
  // Cut after 17 or 24 pulses of the clock: two bytes and a bit, or three bytes.
  for (const impulsions of [17, 24]) {
    const capture = changer(
      mode0,
      (n) => {
        const f = fronts(n);
        n.fill(n[f[8] - 1], f[8], f[8] + 2);
        return n.slice(0, f[impulsions - 1] + 3);
      },
      { pleine: true },
    );
    const echanges = decoder(capture);
    assert.deepEqual(etats(echanges), [[true, true, true]], String(impulsions));
    assert.equal(echanges[0].raison, 'signal');
  }
});

test('the microphone runs: points taken a little late do not hide the bytes', () => {
  // An edge of the clock is seen one point late: one point then three, where there are two.
  const echanges = decoder(micro);
  assert.deepEqual(lus(echanges), [`${micro.envoyes}/${micro.recus}`]);
  assert.deepEqual(etats(echanges), [SUR]);
});

test('an edge seen one point late or early keeps the bytes, whichever it is', () => {
  const f = fronts(points(mode0));
  for (let i = 0; i < 48; i++) {
    for (const [ou, dit] of [
      [f[i], 'leading edge late'],
      [f[i] - 1, 'leading edge early'],
      [f[i] + 2, 'trailing edge late'],
      [f[i] + 1, 'trailing edge early'],
    ]) {
      const echanges = decoder(changer(mode0, (n) => ((n[ou] ^= SCK), n)));
      assert.deepEqual(lus(echanges), [`${mode0.envoyes}/${mode0.recus}`], `${dit}, ${i}`);
      assert.deepEqual(etats(echanges), [SUR], `${dit}, ${i}`);
    }
  }
});

test('a pulse lost at the start of a byte, with an edge seen late or early beside it', () => {
  for (const change of [
    (n, f) => n.fill(n[f[16] - 1], f[16], f[17] + 1),
    (n, f) => n.fill(n[f[16] - 1], f[16], f[17]).fill(n[f[17]], f[17] - 1, f[17]),
  ]) {
    assert.equal(decoder(coupee(change))[0].raison, 'signal', String(change));
  }
});

test('at half the sampling, a late point is not told from a lost pulse', () => {
  const f = fronts(points(a2MHz));
  const echanges = decoder(changer(a2MHz, (n) => ((n[f[4] + 1] ^= SCK), n)));
  assert.equal(echanges[0].douteux, true);
  assert.deepEqual(lus(echanges), ['/']);
});
