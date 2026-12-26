// serie-bonjour-v1c.json was taken on a real V1c: print("Bonjour"), with PB10 and PB11 only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caracteres, decoderSerie, enMessages, finDuProgrammeVue } from './serie.mjs';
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

test('a doubt ends the decoding, the messages already closed stay sure', () => {
  const avant = points('un\r\n');
  const faux = points('ab\r\n', { sansArret: [0] });
  const c = capture([...avant, ...faux, ...points('deux\r\n')]);
  const [sur, douteux, ...reste] = decoderSerie(c);
  assert.equal(reste.length, 0);
  assert.deepEqual(etats(c), [SUR, DOUTEUX]);
  assert.equal(Buffer.from(sur.parties[0].octets).toString(), 'un\r\n');
  assert.deepEqual(douteux.parties[0].octets, []);
  // From its first falling edge to the end of the capture.
  assert.deepEqual([douteux.debut, douteux.fin], [avant.length + 100, c.duree]);
});

test('nothing after a doubt, neither after the end of the program nor after a pause', () => {
  const erreur = [
    ...points('a\r\n\x04Trace', { sansArret: [0] }),
    ...Array(100).fill(1),
    ...points('back\r\n'),
  ];
  assert.deepEqual(etats(capture(erreur)), [DOUTEUX]);
  const ligne = [...points('ab', { sansArret: [0] }), ...points(' 21\r\n')];
  assert.deepEqual(etats(capture(ligne)), [DOUTEUX]);
});

// Where the bit of this rank (0 the start) of the byte i starts, in bytes without any gap.
const debutDuBit = (i, rang) => Math.round(100 + (10 * i + rang) * (1e6 / 115200));
const inverser = (niveaux, point) => niveaux.map((v, i) => (i === point ? 1 - v : v));

test('one point flipped in the middle of a bit makes its message doubtful', () => {
  const niveaux = points('ok\r\nA\r\n');
  // Each of the ten bits of the A, up to the middle of its stop bit.
  for (let rang = 0; rang < 10; rang++) {
    const c = capture(inverser(niveaux, debutDuBit(4, rang) + 3));
    assert.deepEqual(etats(c), [SUR, DOUTEUX], `bit ${rang}`);
    const [sur, douteux] = decoderSerie(c);
    assert.equal(Buffer.from(sur.parties[0].octets).toString(), 'ok\r\n');
    assert.deepEqual(douteux.parties[0].octets, []);
    assert.equal(douteux.fin, c.duree);
  }
  // Read high in its middle, the start bit is damaged, not a glitch on an idle line.
  const milieu = Math.floor(debutDuBit(4, 0) + 0.5 * (1e6 / 115200));
  assert.deepEqual(etats(capture(inverser(niveaux, milieu))), [SUR, DOUTEUX]);
});

test('RX changes nothing', () => {
  for (const niveaux of [
    points('ok\r\nA\r\n'),
    inverser(points('ok\r\nA\r\n'), debutDuBit(4, 3)),
  ]) {
    const c = capture(niveaux);
    let graine = 1;
    const suites = [];
    for (const niveau of niveaux) {
      graine = (graine * 48271) % 2147483647;
      suites.push([(graine & 1 ? RX : 0) | (niveau ? TX : 0), 1]);
    }
    assert.deepEqual(decoderSerie({ ...c, suites }), decoderSerie(c));
  }
});

test('no false alarm on random messages, at any sampling phase, with a clock 3 % off', () => {
  let graine = 7;
  const hasard = (n) => (graine = (graine * 48271) % 2147483647) % n;
  for (let essai = 0; essai < 300; essai++) {
    const frequence = essai % 2 ? 2e6 : 1e6;
    const bit = frequence / (115200 * [0.97, 1, 1.03][essai % 3]);
    const phase = hasard(1000) / 1000;
    const octets = Array.from({ length: 1 + hasard(20) }, () => hasard(256)).map((o) =>
      o === 4 ? 10 : o,
    );
    // The bits on the line, with up to two idle ones between bytes.
    const bits = octets.flatMap((octet) => [
      0,
      ...Array.from({ length: 8 }, (_, k) => (octet >> k) & 1),
      1,
      ...Array(hasard(3)).fill(1),
    ]);
    const niveaux = Array.from({ length: Math.ceil((bits.length + 30) * bit) }, (_, i) => {
      const rang = Math.floor((i + phase) / bit) - 15;
      return bits[rang] ?? 1;
    });
    const messages = decoderSerie(capture(niveaux, { frequence }));
    const dit = `${essai} ${octets}`;
    assert.deepEqual(
      messages.map((m) => m.parties[0].octets),
      enMessages(octets),
      dit,
    );
    assert.ok(
      messages.every((m) => !m.douteux && !m.coupe),
      dit,
    );
  }
});

test('a capture that starts in a character is doubtful to its end', () => {
  const debut = points('U\r\n');
  // From the middle of the start bit of the first byte.
  const c = capture([...debut.slice(104), ...points('ok\r\n')]);
  assert.deepEqual(etats(c), [DOUTEUX]);
  const [m] = decoderSerie(c);
  assert.deepEqual([m.parties[0].octets, m.debut, m.fin], [[], 0, c.duree]);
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
  // Its window goes to the end of the capture, which shows what was received of the byte.
  assert.equal(decoderSerie(c).at(-1).fin, c.duree);
});

test('a low at the very end, before the middle of a start bit, is no message of its own', () => {
  assert.deepEqual(decoderSerie(capture([1, 1, 1, 0, 0])), []);
  assert.deepEqual(etats(capture([...points('a\r\n'), 0, 0])), [SUR]);
  // But it may be the next byte of a line that has not ended.
  assert.deepEqual(etats(capture([...points('a'), 0, 0])), [COUPE]);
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

test('the end of the program is seen at its 0x04, unless a doubt came before', () => {
  assert.equal(finDuProgrammeVue(signal('ok\r\n\x04Traceback')), true);
  assert.equal(finDuProgrammeVue(signal('\x04')), true);
  assert.equal(finDuProgrammeVue(signal('ok\r\n')), false);
  assert.equal(finDuProgrammeVue(bonjour), false);
  assert.equal(finDuProgrammeVue(signal('a\x04', { sansArret: [0] })), false);
  // Cut in the middle of the 0x04.
  const entier = points('\x04');
  assert.equal(finDuProgrammeVue(capture(entier.slice(0, 140), { pleine: true })), false);
});
