// The captures were taken on a real V1c, with MicroPython and nothing on the connector: MISO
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
  const [e] = decoder(mode0, { ...mode0.reglage, horloge: 2e6 });
  assert.equal(hexa(e.parties[0].envoyes), mode0.envoyes);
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
