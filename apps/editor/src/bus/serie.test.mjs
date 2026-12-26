// serie-bonjour-v1c.json was taken on a real V1c: print("Bonjour"), with PB10 and PB11 only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caracteres, decoderSerie, enMessages } from './serie.mjs';
import bonjour from './captures/serie-bonjour-v1c.json' with { type: 'json' };

const RX = 1;
const TX = 2;

// TX, one level per point: an idle line, then 8N1 bytes, the lightest bit first. ecart: the error
// of the clock of the sender. repos: the idle time before, between (ecartOctets) and after.
function points(texte, { frequence = 1e6, ecart = 0, ecartOctets = 0, sansArret = [] } = {}) {
  const bit = frequence / (115200 * (1 + ecart));
  const repos = Math.round(frequence * 100e-6);
  const niveaux = Array(repos).fill(1);
  // Where each bit ends, in real time: no rounding adds up.
  let temps = repos;
  const poser = (niveau, bits = 1) => {
    temps += bits * bit;
    while (niveaux.length < temps) niveaux.push(niveau);
  };
  [...Buffer.from(texte)].forEach((octet, i) => {
    poser(0);
    for (let k = 0; k < 8; k++) poser((octet >> k) & 1);
    poser(sansArret.includes(i) ? 0 : 1);
    if (ecartOctets) poser(1, ecartOctets);
  });
  poser(1, repos / bit);
  return niveaux;
}

const capture = (niveaux, { frequence = 1e6, pleine = false } = {}) => {
  const suites = [];
  for (const niveau of niveaux) {
    const valeur = RX | (niveau ? TX : 0);
    if (suites.at(-1)?.[0] === valeur) suites.at(-1)[1]++;
    else suites.push([valeur, 1]);
  }
  const duree = Math.round((niveaux.length * 1e6) / frequence);
  return { frequence, points: niveaux.length, duree, pleine, suites };
};
const signal = (texte, options) => capture(points(texte, options), options);
const textes = (c) => decoderSerie(c).map((m) => Buffer.from(m.parties[0].octets).toString('utf8'));
const etats = (c) => decoderSerie(c).map((m) => [m.coupe, m.douteux]);
const SUR = [false, false];
const DOUTEUX = [false, true];
const COUPE = [true, false];

test('print("Bonjour") on a V1c', () => {
  const [m, ...reste] = decoderSerie(bonjour);
  assert.equal(reste.length, 0);
  assert.equal(Buffer.from(m.parties[0].octets).toString(), 'Bonjour\r\n');
  assert.deepEqual([m.coupe, m.douteux], SUR);
  assert.deepEqual([m.bus, m.origine, m.parties.length], ['SERIE', 'mesure', 1]);
  assert.equal(m.parties[0].sens, 'ecriture');
});

test('each byte has its place, from its start bit to the end of its stop bit', () => {
  const [m] = decoderSerie(bonjour);
  const { reperes } = m.parties[0];
  assert.equal(reperes.length, 9);
  // The first falling edge of TX in the capture.
  assert.equal(reperes[0][0], 49);
  reperes.forEach(([de, a], i) => {
    assert.ok(a - de >= 85 && a - de <= 87, `${a - de}`);
    if (i) assert.ok(de >= reperes[i - 1][1]);
  });
  assert.deepEqual([m.debut, m.fin], [reperes[0][0], reperes[8][1]]);
});

test('two lines, two messages', () =>
  assert.deepEqual(textes(signal('a\r\nb\r\n')), ['a\r\n', 'b\r\n']));

test('bytes without any gap, at 1 and 2 MHz, with a clock 2 % off', () => {
  const texte = 'U\u0000ÿ Été 21 😀\r\nfin\r\n';
  for (const frequence of [1e6, 2e6]) {
    for (const ecart of [-0.02, 0, 0.02]) {
      const c = signal(texte, { frequence, ecart });
      assert.deepEqual(textes(c), ['U\u0000ÿ Été 21 😀\r\n', 'fin\r\n'], `${frequence} ${ecart}`);
      assert.deepEqual(etats(c), [SUR, SUR]);
    }
  }
});

test('the debit is that given', () => {
  // Half the speed seen on twice as many points: the same bytes.
  const c = signal('ok\r\n');
  const [m] = decoderSerie({ ...c, frequence: 2e6 }, { debit: 230400 });
  assert.equal(Buffer.from(m.parties[0].octets).toString(), 'ok\r\n');
});

test('an idle line, or no point, has no message', () => {
  assert.deepEqual(decoderSerie(signal('')), []);
  assert.deepEqual(decoderSerie(capture([])), []);
});

test('a glitch of one point is not a character', () => {
  const niveaux = points('a\r\n');
  niveaux[20] = 0;
  niveaux[niveaux.length - 20] = 0;
  const c = capture(niveaux);
  assert.deepEqual(textes(c), ['a\r\n']);
  assert.deepEqual(etats(c), [SUR]);
  // Even on the last point, where the middle of a start bit is not there to be read.
  assert.deepEqual(decoderSerie(capture([1, 1, 1, 0, 1])), []);
});

test('a stop bit at 0: doubtful', () => {
  const [m, ...reste] = decoderSerie(signal('abc\r\n', { sansArret: [1] }));
  assert.equal(reste.length, 0);
  assert.deepEqual([m.coupe, m.douteux], DOUTEUX);
  assert.deepEqual(m.parties[0].octets, [0x61]);
});

test('the doubt covers its message only, and reading starts again after an idle', () => {
  const avant = points('un\r\n');
  const faux = points('ab\r\n', { sansArret: [0] });
  const apres = points('deux\r\n');
  const [sur, douteux, suivant] = decoderSerie(capture([...avant, ...faux, ...apres]));
  assert.deepEqual(
    [sur, douteux, suivant].map((m) => m.douteux),
    [false, true, false],
  );
  assert.equal(Buffer.from(sur.parties[0].octets).toString(), 'un\r\n');
  assert.deepEqual(douteux.parties[0].octets, []);
  assert.ok(douteux.fin > douteux.debut);
  assert.equal(Buffer.from(suivant.parties[0].octets).toString(), 'deux\r\n');
});

test('an idle shorter than ten bits does not resynchronise', () => {
  const c = signal('abcd\r\n', { sansArret: [0], ecartOctets: 5 });
  assert.deepEqual(etats(c), [DOUTEUX]);
  assert.deepEqual(decoderSerie(c)[0].parties[0].octets, []);
});

test('a capture that starts in a character is doubtful up to an idle', () => {
  const debut = points('U\r\n');
  // From the middle of the start bit of the first byte.
  const c = capture([...debut.slice(104), ...points('ok\r\n')]);
  assert.deepEqual(etats(c), [DOUTEUX, SUR]);
  assert.deepEqual(decoderSerie(c)[0].parties[0].octets, []);
  assert.equal(textes(c)[1], 'ok\r\n');
});

test('a line held at 0 is one doubtful message without a byte', () => {
  const [m, ...reste] = decoderSerie(capture(Array(1000).fill(0)));
  assert.equal(reste.length, 0);
  assert.deepEqual([m.coupe, m.douteux, m.parties[0].octets], [false, true, []]);
});

test('the capture ends in a character: cut', () => {
  const niveaux = points('a\r\nbc');
  // In the middle of the last byte.
  const c = capture(niveaux.slice(0, -140));
  assert.deepEqual(textes(c), ['a\r\n', 'b']);
  assert.deepEqual(etats(c), [SUR, COUPE]);
  // Before the middle of a start bit, the line still low.
  assert.deepEqual(etats(capture([1, 1, 1, 0, 0])), [COUPE]);
});

test('a full capture cuts the line that has not ended, not a finished one', () => {
  assert.deepEqual(etats(signal('a\r\nbc', { pleine: true })), [SUR, COUPE]);
  assert.deepEqual(etats(signal('a\r\n', { pleine: true })), [SUR]);
  // Not full: the program wrote no end of line.
  assert.deepEqual(etats(signal('a\r\nbc')), [SUR, SUR]);
});

test('600 characters cut by a full capture', () => {
  const niveaux = points(`debut\r\n${'x'.repeat(600)}\r\n`).slice(0, 50000);
  const [premier, long, ...reste] = decoderSerie(capture(niveaux, { pleine: true }));
  assert.equal(reste.length, 0);
  assert.deepEqual([premier.coupe, premier.douteux], SUR);
  assert.deepEqual([long.coupe, long.douteux], COUPE);
  assert.ok(long.parties[0].octets.length > 550);
  assert.ok(long.parties[0].octets.every((o) => o === 0x78));
});

test('what follows the end of the program is not shown', () => {
  assert.deepEqual(textes(signal('a\r\n\x04Traceback\r\n\x04>')), ['a\r\n']);
  assert.deepEqual(textes(signal('a\x04b')), ['a']);
  assert.deepEqual(decoderSerie(signal('\x04\x04>')), []);
  // It ended: nothing of it is cut.
  assert.deepEqual(etats(signal('a\x04b', { pleine: true })), [SUR]);
});

test('messages cut after each end of line', () => {
  assert.deepEqual(enMessages([]), []);
  assert.deepEqual(enMessages([97, 13, 10, 10, 98]), [[97, 13, 10], [10], [98]]);
});

test('characters', () => {
  assert.deepEqual(caracteres([0xc3, 0x89, 0x74]), [
    { texte: 'É', octets: [0xc3, 0x89] },
    { texte: 't', octets: [0x74] },
  ]);
  assert.deepEqual(caracteres([0xff, 0x00]), [
    { texte: null, octets: [0xff] },
    { texte: null, octets: [0x00] },
  ]);
  assert.deepEqual(caracteres([0xf0, 0x9f, 0x98, 0x80]), [
    { texte: '😀', octets: [0xf0, 0x9f, 0x98, 0x80] },
  ]);
  // The end of a line and the tab are kept.
  assert.deepEqual(
    caracteres([0x0d, 0x0a, 0x09]).map((c) => c.texte),
    ['\r', '\n', '\t'],
  );
  assert.deepEqual(caracteres([0xef, 0xbb, 0xbf])[0].texte, '\ufeff');
});

test('what is not a character is given byte by byte', () => {
  for (const octets of [
    [0x80], // a continuation alone
    [0xc3], // incomplete
    [0xe2, 0x82], // incomplete
    [0xc0, 0xaf], // overlong
    [0xe0, 0x80, 0xaf], // overlong
    [0xed, 0xa0, 0x80], // a surrogate
    [0xf4, 0x90, 0x80, 0x80], // above the last one
    [0x1b], // a control character
    [0x7f],
    [0xc2, 0x85], // a control character of two bytes
  ]) {
    assert.deepEqual(
      caracteres(octets),
      octets.map((o) => ({ texte: null, octets: [o] })),
      `${octets}`,
    );
  }
  assert.deepEqual(
    caracteres([0xc3, 0x41]).map((c) => c.texte),
    [null, 'A'],
  );
});
