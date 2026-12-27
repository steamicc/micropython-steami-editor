// The captures were taken on real boards (V1c, and V1b for the identity).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controler, decoderI2c, ligneBloquee } from './i2c.mjs';
import { decrire, regrouper } from './phrases.mjs';
import lecture from './captures/lecture-v1c.json' with { type: 'json' };
import premiere from './captures/premiere-v1c.json' with { type: 'json' };
import absente from './captures/absente-v1c.json' with { type: 'json' };
import balayage from './captures/balayage-v1c.json' with { type: 'json' };
import identite from './captures/identite-v1b.json' with { type: 'json' };

const court = (e) => e.parties.map((p) => [p.adresse, p.sens[0], ...p.octets]);

// Samples of a capture, one value per point, to alter a real signal.
const echantillons = (capture) => capture.suites.flatMap(([v, n]) => Array(n).fill(v));
const avec = (capture, points) => {
  const suites = [];
  for (const v of points) {
    if (suites.at(-1)?.[0] === v) suites.at(-1)[1] += 1;
    else suites.push([v, 1]);
  }
  return { ...capture, points: points.length, suites };
};
const point = (capture, us) => Math.round((us * capture.frequence) / 1e6);
// Point of the first clock pulse of a byte.
const impulsion = (capture, echange, partie, octet) =>
  point(capture, decoderI2c(capture)[echange].parties[partie].reperes[octet][0]);

const intacts = decoderI2c(lecture);
const douteux = (echanges) => echanges.map((e) => e.douteux);
const seulLeTroisieme = intacts.map((_, i) => i === 2);

test('a usual reading of the temperature, on a V1c', () => {
  const e = decoderI2c(lecture);
  assert.deepEqual(e.map(court), [
    [
      [0x76, 'e', 0xf4],
      [0x76, 'l', 0x24],
    ],
    [
      [0x76, 'e', 0xf4],
      [0x76, 'l', 0x24],
    ],
    [[0x76, 'e', 0xf4, 0x25]],
    [
      [0x76, 'e', 0xf4],
      [0x76, 'l', 0x25],
    ],
    [
      [0x76, 'e', 0xf2],
      [0x76, 'l', 0x01],
    ],
    [
      [0x76, 'e', 0xf3],
      [0x76, 'l', 0x0c],
    ],
    [
      [0x76, 'e', 0xf3],
      [0x76, 'l', 0x0c],
    ],
    [
      [0x76, 'e', 0xf3],
      [0x76, 'l', 0x04],
    ],
    [
      [0x76, 'e', 0xf7],
      [0x76, 'l', 0x52, 0x65, 0x00, 0x80, 0x61, 0x00, 0x56, 0x89],
    ],
  ]);
  assert.ok(e.every((x) => !x.coupe && !x.douteux));
  assert.equal(controler(lecture), null);
});

test('acknowledges, with the last byte of a read refused', () => {
  const [ecriture, relue] = intacts[0].parties;
  assert.deepEqual(ecriture.accuses, [true, true]);
  assert.deepEqual(relue.accuses, [true, false]);
});

test('a measured exchange says its bus and its times in microseconds', () => {
  assert.equal(intacts[0].bus, 'I2CINT');
  assert.equal(intacts[0].origine, 'mesure');
  assert.equal(decoderI2c(lecture, { bus: 'I2CEXT' })[0].bus, 'I2CEXT');
  let avant = 0;
  for (const e of intacts) {
    assert.ok(e.debut >= avant && e.fin > e.debut);
    let repere = e.debut;
    for (const p of e.parties) {
      assert.equal(p.reperes.length, p.accuses.length);
      for (const [debut, fin] of p.reperes) {
        assert.ok(debut > repere && fin > debut && fin < e.fin);
        // Nine clock periods at about 130 kHz.
        assert.ok(fin - debut > 30 && fin - debut < 200);
        repere = fin;
      }
    }
    avant = e.fin;
  }
  assert.ok(avant <= lecture.duree);
});

test('nobody answers at 0x77', () => {
  const e = decoderI2c(absente);
  assert.ok(e.length > 0);
  for (const x of e) {
    assert.deepEqual(court(x), [[0x77, 'e']]);
    assert.deepEqual(x.parties[0].accuses, [false]);
    assert.ok(!x.coupe && !x.douteux);
  }
});

test('a scan of the bus', () => {
  const e = decoderI2c(balayage);
  assert.equal(e.length, 112);
  assert.ok(e.every((x) => x.parties.length === 1 && x.parties[0].octets.length === 0));
  assert.ok(e.every((x) => !x.coupe && !x.douteux));
  const adresses = e.map((x) => x.parties[0].adresse);
  assert.ok(adresses.every((a, i) => i === 0 || a > adresses[i - 1]));
  assert.deepEqual(
    e.filter((x) => x.parties[0].accuses[0]).map((x) => x.parties[0].adresse),
    [0x1e, 0x29, 0x3b, 0x55, 0x6b, 0x76],
  );
  const lignes = regrouper(e);
  assert.equal(lignes.length, 1);
  assert.deepEqual(lignes[0].echange.balayage, [0x1e, 0x29, 0x3b, 0x55, 0x6b, 0x76]);
});

test('the first reading fills the memory and keeps every exchange whole', () => {
  const e = decoderI2c(premiere);
  assert.equal(premiere.pleine, true);
  assert.equal(controler(premiere), null);
  assert.ok(e.every((x) => !x.coupe && !x.douteux));
  const etalonnage = e.find((x) => x.parties[0].octets[0] === 0x88);
  assert.equal(etalonnage.parties[1].sens, 'lecture');
  assert.equal(etalonnage.parties[1].octets.length, 26);
});

test('the identity of the magnetometer, on a V1b', () => {
  assert.deepEqual(decoderI2c(identite).map(court), [
    [
      [0x1e, 'e', 0x4f],
      [0x1e, 'l', 0x40],
    ],
  ]);
});

test('a capture that stops in the middle of a byte cuts the last exchange only', () => {
  const [debut, fin] = intacts[8].parties[1].reperes[3];
  const coupee = avec(lecture, echantillons(lecture).slice(0, point(lecture, (debut + fin) / 2)));
  const e = decoderI2c(coupee);
  assert.deepEqual(
    e.map((x) => x.coupe),
    intacts.map((_, i) => i === 8),
  );
  assert.ok(e.every((x) => !x.douteux));
  assert.deepEqual(court(e[8]), [
    [0x76, 'e', 0xf7],
    [0x76, 'l', 0x52, 0x65],
  ]);
});

test('a missing clock pulse makes its exchange doubtful, and no other', () => {
  const points = echantillons(lecture);
  for (let i = impulsion(lecture, 2, 0, 1); points[i] & 1; i++) points[i] &= ~1;
  const e = decoderI2c(avec(lecture, points));
  assert.deepEqual(douteux(e), seulLeTroisieme);
  e.splice(2, 1);
  assert.deepEqual(e.map(court), intacts.toSpliced(2, 1).map(court));
});

test('a phase of SCL of a single point is doubtful', () => {
  const points = echantillons(lecture);
  for (let i = impulsion(lecture, 2, 0, 1) + 1; points[i] & 1; i++) points[i] &= ~1;
  const e = decoderI2c(avec(lecture, points));
  assert.deepEqual(douteux(e), seulLeTroisieme);
  // The bytes are still all there: only the doubt says that they may be wrong.
  assert.deepEqual(e.map(court), intacts.map(court));
});

test('SDA changing at the same point as a rise of SCL is doubtful', () => {
  const points = echantillons(lecture);
  // 0xF4 starts with a one after the zero of the acknowledge: delay that change
  // of SDA until the clock rises.
  const montee = impulsion(lecture, 2, 0, 1);
  assert.equal(points[montee - 1], 2);
  for (let i = montee - 1; points[i] === 2; i--) points[i] = 0;
  assert.deepEqual(douteux(decoderI2c(avec(lecture, points))), seulLeTroisieme);
});

test('a capture that starts in the middle of an exchange gives nothing before a start', () => {
  const [debut, fin] = intacts[0].parties[1].reperes[1];
  const tronquee = avec(lecture, echantillons(lecture).slice(point(lecture, (debut + fin) / 2)));
  assert.deepEqual(decoderI2c(tronquee).map(court), intacts.slice(1).map(court));
});

const contenu = (e) =>
  JSON.stringify(e.parties.map((p) => [p.adresse, p.sens, p.octets, p.accuses]));
const certain = (e) => !e.douteux && !e.coupe;
// Exchanges told as certain that no exchange of the intact capture matches.
const fausses = (echanges, vrais) =>
  echanges.filter(
    (e) =>
      certain(e) &&
      !vrais.some((v) => v.debut < e.fin && v.fin > e.debut && contenu(v) === contenu(e)),
  );

test('a glitch inside an address never makes its exchange vanish', () => {
  const vrais = decoderI2c(balayage);
  const k = vrais.findIndex((x) => x.parties[0].adresse === 0x76);
  for (const rang of [2, 4]) {
    const points = echantillons(balayage);
    let i = impulsion(balayage, k, 0, 0);
    for (let n = 0; n < rang; n++) {
      while (points[i] & 1) i++;
      while (!(points[i] & 1)) i++;
    }
    points[i + 2] ^= 2;
    const e = decoderI2c(avec(balayage, points));
    assert.ok(e.length >= 112);
    assert.ok(e.some((x) => x.douteux && x.parties.length === 0));
    assert.deepEqual(fausses(e, vrais), []);
    // The scan stays in one line, which tells nothing.
    const lignes = regrouper(e);
    assert.equal(lignes.length, 1);
    assert.equal(decrire(lignes[0].echange).phrase, null);
  }
});

// Where SDA falls while SCL stays high, inside an exchange.
function* reprises(capture, points) {
  for (const { debut, fin } of decoderI2c(capture)) {
    for (let i = point(capture, debut) + 1; i < point(capture, fin); i++) {
      if (points[i - 1] === 3 && points[i] === 1) yield i;
    }
  }
}

test('the high phase of SCL around a repeated start, lost as a whole, is doubtful', () => {
  for (const capture of [lecture, premiere, identite]) {
    const vrais = decoderI2c(capture);
    const intacte = echantillons(capture);
    let vues = 0;
    for (const reprise of reprises(capture, intacte)) {
      const points = [...intacte];
      for (let i = reprise; points[i] & 1; i++) points[i] &= ~1;
      for (let i = reprise - 1; points[i] & 1; i--) points[i] &= ~1;
      const e = decoderI2c(avec(capture, points));
      assert.deepEqual(fausses(e, vrais), []);
      assert.equal(e.filter((x) => x.douteux).length, 1);
      vues++;
    }
    assert.equal(vues, vrais.filter((e) => e.parties.length === 2).length);
  }
});

test('a glitch of SCL on the idle bus, before the first start, leaves its exchange sure', () => {
  for (const capture of [lecture, identite, absente]) {
    const vrais = decoderI2c(capture);
    const intacte = echantillons(capture);
    // Right before the start, the glitch hides when SDA fell.
    for (let i = 1; i < point(capture, vrais[0].debut) - 1; i++) {
      const points = [...intacte];
      points[i] ^= 1;
      const e = decoderI2c(avec(capture, points));
      assert.deepEqual(e.map(contenu), vrais.map(contenu));
      assert.ok(!e[0].douteux, `at the point ${i}`);
    }
  }
});

test('a glitch of SCL after an exchange still makes it doubtful', () => {
  const vrais = decoderI2c(premiere);
  const points = echantillons(premiere);
  // A false stop inside the long reading, then a low phase of a single point.
  assert.deepEqual(points.slice(18555, 18559), [1, 2, 2, 3]);
  points[18556] ^= 1;
  const e = decoderI2c(avec(premiere, points));
  assert.deepEqual(fausses(e, vrais), []);
});

// A whole writing at 100 kHz, sampled at 2 MHz, whose last byte is refused.
function ecritureRefusee(adresse, octets) {
  const points = Array(100).fill(3);
  const pendant = (niveau, n) => points.push(...Array(n).fill(niveau));
  pendant(1, 10);
  const envoyes = [adresse * 2, ...octets];
  for (const [i, octet] of envoyes.entries()) {
    const refus = i === envoyes.length - 1 ? 1 : 0;
    for (const bit of [...octet.toString(2).padStart(8, '0')].map(Number).concat(refus)) {
      pendant(bit * 2, 10);
      pendant(bit * 2 + 1, 10);
    }
  }
  pendant(0, 10);
  pendant(1, 10);
  pendant(3, 100);
  return avec({ frequence: 2_000_000 }, points);
}

test('a refused writing that holds the address of a reading is sure when its clock is whole', () => {
  // 0x77 is 0x3B * 2 + 1, and the letter w.
  for (const octets of [
    [0x11, 0x77, 0x69, 0x6b],
    [0x11, 0x69, 0x77],
  ]) {
    const [e, ...autres] = decoderI2c(ecritureRefusee(0x3b, octets));
    assert.equal(autres.length, 0);
    assert.deepEqual(court(e), [[0x3b, 'e', ...octets]]);
    assert.equal(e.douteux, false);
    assert.match(decrire(e).phrase, /n’a pas été acquitté/);
  }
});

test('a capture that stops inside an address keeps the cut exchange', () => {
  const debut = impulsion(lecture, 8, 0, 0);
  const e = decoderI2c(avec(lecture, echantillons(lecture).slice(0, debut + 10)));
  assert.equal(e.length, 9);
  assert.deepEqual([e[8].coupe, e[8].parties], [true, []]);
});

test('SDA and SCL falling together on an idle bus is a start that may be missed', () => {
  const points = echantillons(lecture);
  let i = point(lecture, intacts[2].debut);
  while (points[i] & 1) points[i++] = 3;
  points[i] = 0;
  const e = decoderI2c(avec(lecture, points));
  assert.deepEqual(douteux(e), seulLeTroisieme);
});

test('a start that no stop precedes after unexplained clock pulses is doubtful', () => {
  // The start of the first exchange is lost: its repeated start opens the read alone.
  const points = echantillons(lecture);
  for (let i = point(lecture, intacts[0].debut); points[i] & 1; i++) points[i] |= 2;
  const e = decoderI2c(avec(lecture, points));
  assert.ok(e[0].douteux);
  assert.deepEqual(fausses(e, intacts), []);
});

// The same capture with SDA inverted during one point, without expanding it.
function* parasites(capture) {
  for (const [k, [v, n]] of capture.suites.entries()) {
    for (let i = 0; i < n; i++) {
      const morceaux = [
        [v, i],
        [v ^ 2, 1],
        [v, n - i - 1],
      ].filter(([, long]) => long > 0);
      const suites = capture.suites.toSpliced(k, 1, ...morceaux);
      // Neighbouring runs of the same level make one run, as on the board.
      for (let j = Math.min(k + morceaux.length, suites.length - 1); j >= Math.max(k, 1); j--) {
        if (suites[j][0] === suites[j - 1][0])
          suites.splice(j - 1, 2, [suites[j][0], suites[j - 1][1] + suites[j][1]]);
      }
      yield { ...capture, suites };
    }
  }
}

test('one glitch on SDA, anywhere, never gives a wrong exchange as certain', () => {
  for (const capture of [lecture, identite]) {
    const vrais = decoderI2c(capture);
    let ratees = 0;
    for (const alteree of parasites(capture)) {
      if (fausses(decoderI2c(alteree), vrais).length) ratees++;
    }
    // The bound is the number measured on these captures.
    assert.equal(ratees, 0);
  }
});

test('the number of points must match the duration that the board measured', () => {
  const capture = { frequence: 2e6, duree: 14309, pleine: false, defaut: null };
  assert.equal(controler({ ...capture, points: 14000 }), 'points');
  assert.equal(controler({ ...capture, points: 28100 }), null);
  // Up to 100 µs more points than the duration.
  assert.equal(controler({ ...capture, points: 28818 }), null);
  assert.equal(controler({ ...capture, points: 28819 }), 'points');
  assert.equal(controler({ ...capture, points: 14000, defaut: 'dma' }), 'dma');
  assert.equal(controler({ ...capture, points: 28618, defaut: 'reglage' }), 'reglage');
});

test('a full capture is only judged on missing points', () => {
  const capture = { frequence: 2e6, pleine: true, defaut: null, points: 14000 };
  assert.equal(controler({ ...capture, duree: 14309 }), null);
  assert.equal(controler({ ...capture, duree: 6000 }), 'points');
});

test('a line held low from end to end', () => {
  assert.equal(ligneBloquee({ suites: [[1, 5000]] }), 'SDA');
  assert.equal(ligneBloquee({ suites: [[2, 5000]] }), 'SCL');
  assert.equal(ligneBloquee(lecture), null);
});
