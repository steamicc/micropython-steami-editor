import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerReleve } from './releve.mjs';
import lecture from '../bus/captures/lecture-v1c.json' with { type: 'json' };

// The runs as the board sends them: 2 bytes each, little endian, SDA then SCL then
// 14 bits of duration; 240 bytes per message.
function messages(suites, { n, f = 2000000, defaut = 0, pleine = 0, k } = {}) {
  const octets = [];
  let points = 0;
  for (const [niveau, duree] of suites) {
    points += duree;
    for (let reste = duree; reste > 0; reste -= 16383) {
      const mot = (niveau << 14) | Math.min(reste, 16383);
      octets.push(mot & 255, mot >> 8);
    }
  }
  const morceaux = [];
  for (let i = 0; i < octets.length; i += 240) {
    const d = Buffer.from(octets.slice(i, i + 240)).toString('base64');
    morceaux.push({ type: 'suites', d });
  }
  const debut = { type: 'capture', ligne: 6, passage: 2, f, n: n ?? points, us: 14309, pleine };
  return [{ ...debut, defaut }, ...morceaux, { type: 'capture_fin', k: k ?? octets.length / 2 }];
}

function relever(recus) {
  const captures = [];
  const fins = [];
  const etats = [];
  const releve = creerReleve({
    surCapture: (c) => captures.push(c),
    surFin: (f) => fins.push(f),
    surEtat: (e) => etats.push(e),
  });
  for (const message of recus) releve.recevoir(message);
  return { captures, fins, etats };
}

const uneSeule = (recus) => {
  const { captures } = relever(recus);
  assert.equal(captures.length, 1);
  return captures[0];
};

test('a whole capture gives back its exact runs', () => {
  const recus = messages(lecture.suites);
  assert.ok(recus.length > 3, 'several chunks');
  assert.deepEqual(uneSeule(recus), {
    ligne: 6,
    passage: 2,
    capture: {
      frequence: 2000000,
      points: 28656,
      duree: 14309,
      pleine: false,
      suites: lecture.suites,
      defaut: null,
    },
  });
});

test('a duration of 40 000 points comes in three runs and makes one', () => {
  const recus = messages([
    [3, 40000],
    [1, 2],
  ]);
  assert.equal(recus.at(-1).k, 4);
  assert.deepEqual(uneSeule(recus).capture.suites, [
    [3, 40000],
    [1, 2],
  ]);
});

test('the defaults and the full buffer told by the board', () => {
  const { capture } = uneSeule(messages([[3, 10]], { defaut: 1, pleine: 1 }));
  assert.equal(capture.defaut, 'dma');
  assert.equal(capture.pleine, true);
  assert.equal(uneSeule(messages([[3, 10]], { defaut: 2 })).capture.defaut, 'reglage');
  for (const defaut of ['push', 'length', '1', -1, 1.5, 3, null]) {
    const { capture } = uneSeule(messages([[3, 10]], { defaut }));
    assert.equal(capture.defaut, 'reglage', String(defaut));
  }
});

test('a wrong count of runs or of points spoils the capture', () => {
  const suites = lecture.suites;
  assert.equal(uneSeule(messages(suites, { k: 3 })).capture.defaut, 'reglage');
  assert.equal(uneSeule(messages(suites, { n: 28657 })).capture.defaut, 'reglage');
  const [debut, premier, ...reste] = messages(suites);
  assert.equal(uneSeule([debut, ...reste]).capture.defaut, 'reglage', 'a missing chunk');
  assert.equal(
    uneSeule([debut, premier, premier, ...reste]).capture.defaut,
    'reglage',
    'a repeated chunk',
  );
  for (const d of ['%%%', 'AQ==', undefined]) {
    const recus = messages([[3, 1]]);
    recus[1] = { type: 'suites', d };
    assert.equal(uneSeule(recus).capture.defaut, 'reglage', String(d));
  }
});

test('a capture that never ends is not told', () => {
  const coupee = messages(lecture.suites).slice(0, -1);
  assert.deepEqual(relever(coupee).captures, []);
  // The next one starts over, and the end forgets the one in progress.
  assert.equal(uneSeule([...coupee, ...messages([[3, 5]])]).capture.points, 5);
  const fin = { type: 'fin', passages: 2 };
  assert.deepEqual(relever([...coupee, fin, { type: 'capture_fin', k: 1 }]).captures, []);
});

test('a header without its numbers, and chunks without a header, are ignored', () => {
  const [debut, ...reste] = messages([[3, 5]]);
  assert.deepEqual(relever([{ ...debut, f: 0 }, ...reste]).captures, []);
  assert.deepEqual(relever([{ ...debut, n: '5' }, ...reste]).captures, []);
  assert.deepEqual(relever(reste).captures, []);
});

test('the state of the board, the end, and an unknown type', () => {
  const [debut, ...reste] = messages([[3, 5]]);
  const recu = relever([
    { type: 'pret', n: 50000 },
    { type: 'memoire' },
    debut,
    { type: 'valeur', v: 1 },
    ...reste,
    { type: 'fin', passages: 0 },
  ]);
  assert.deepEqual(recu.etats, ['pret', 'memoire']);
  assert.equal(recu.captures[0].capture.defaut, null);
  assert.deepEqual(recu.fins, [{ passages: 0 }]);
});

test('a capture closed without the end of the line says so', () => {
  const [debut, ...reste] = messages([[3, 5]]);
  assert.equal(uneSeule([{ ...debut, s: 1 }, ...reste]).capture.sansFin, true);
  assert.equal('sansFin' in uneSeule([{ ...debut, s: 0 }, ...reste]).capture, false);
});

test('a value: its line, its passage and its texts, even between two chunks', () => {
  const valeurs = [];
  const captures = [];
  const releve = creerReleve({
    surCapture: (c) => captures.push(c),
    surFin: () => {},
    surEtat: () => {},
    surValeur: (v) => valeurs.push(v),
  });
  const bonne = { type: 'valeur', ligne: 6, passage: 3, v: ["'a'", '26.4'] };
  const [debut, ...reste] = messages([[3, 5]]);
  for (const message of [debut, bonne, ...reste]) releve.recevoir(message);
  assert.deepEqual(valeurs, [{ ligne: 6, passage: 3, textes: ["'a'", '26.4'] }]);
  assert.equal(captures[0].capture.defaut, null);
  for (const partie of [
    { v: undefined },
    { v: '26.4' },
    { v: [26.4] },
    { v: [null] },
    { v: { 0: '1' } },
    { ligne: '6' },
    { passage: 1.5 },
    { passage: 0 },
  ]) {
    releve.recevoir({ ...bonne, ...partie });
  }
  assert.equal(valeurs.length, 1);
});

// The board cuts a run only at the longest duration: else a level was altered on the way.
test('two runs of the same level in a row give no capture, unless the first is the longest', () => {
  const defauts = (suites) => uneSeule(messages(suites)).capture.defaut;
  const mot = (niveau, duree) => {
    const m = (niveau << 14) | duree;
    return [m & 255, m >> 8];
  };
  const brut = (...mots) => {
    const d = Buffer.from(mots.flat()).toString('base64');
    const n = mots.reduce((somme, [a, b]) => somme + ((a | (b << 8)) & 0x3fff), 0);
    const [entete] = messages([], { n });
    return [entete, { type: 'suites', d }, { type: 'capture_fin', k: mots.length }];
  };
  // 40000 points: cut in three, at the longest duration.
  assert.equal(defauts([[3, 40000]]), null);
  assert.equal(uneSeule(brut(mot(3, 100), mot(3, 50))).capture.defaut, 'reglage');
  assert.equal(uneSeule(brut(mot(3, 16383), mot(3, 50))).capture.defaut, null);
  assert.equal(uneSeule(brut(mot(3, 16383), mot(3, 50), mot(3, 5))).capture.defaut, 'reglage');
  // Over two messages.
  const [entete, premier] = brut(mot(1, 100));
  const suite = brut(mot(1, 50))[1];
  const deux = [{ ...entete, n: 150 }, premier, suite, { type: 'capture_fin', k: 2 }];
  assert.equal(uneSeule(deux).capture.defaut, 'reglage');
});

test('the modules of the Jacdac line: their identifiers and the classes of their services', () => {
  const tables = [];
  const releve = creerReleve({
    surCapture: () => {},
    surFin: () => {},
    surEtat: () => {},
    surModules: (table) => tables.push(table),
  });
  const recevoir = (m) => releve.recevoir({ type: 'modules', m });
  recevoir('e031165675cb77ef:17dc9a1c;5bed000000000001:1473a263,f7dc9a1c;5bed000000000002:');
  assert.deepEqual(tables, [
    {
      e031165675cb77ef: [0x17dc9a1c],
      '5bed000000000001': [0x1473a263, 0xf7dc9a1c],
      '5bed000000000002': [],
    },
  ]);
  for (const m of [
    ...[undefined, null, 3, {}, '', ';', 'e031165675cb77ef', 'e031:17dc9a1c'],
    ...['e031165675cb77ef:17dc9a1c;', 'e031165675cb77ef:17dc9a1c,', 'e031165675cb77ef:g'],
    ...['e031165675cb77ef:17dc9a1c17', 'e031165675cb77ef:7dc9a1c'],
  ]) {
    recevoir(m);
  }
  // One character lost anywhere, without the mark of the DAPLink.
  const juste = 'e031165675cb77ef:17dc9a1c;5bed000000000001:1473a263,f7dc9a1c';
  for (let i = 0; i < juste.length; i++) recevoir(juste.slice(0, i) + juste.slice(i + 1));
  assert.equal(tables.length, 1, 'nothing of a message that is altered');
});

// The runs of the SPI bus: four lines, then 12 bits of duration; its header holds CR1.
function messagesSpi(mots, cr1 = 0x36c) {
  const d = Buffer.from(mots.flatMap(([v, n]) => [n & 255, (v << 4) | (n >> 8)])).toString(
    'base64',
  );
  const n = mots.reduce((somme, [, duree]) => somme + duree, 0);
  const debut = { type: 'capture', ligne: 6, passage: 1, f: 4000000, n, us: 100, pleine: 0 };
  return [
    { ...debut, defaut: 0, cr1 },
    { type: 'suites', d },
    { type: 'capture_fin', k: mots.length },
  ];
}

test('SPI: runs of four lines, cut only at 4095 points', () => {
  const { capture } = uneSeule(
    messagesSpi([
      [15, 4095],
      [15, 5],
      [8, 1],
      [0, 300],
    ]),
  );
  assert.equal(capture.defaut, null);
  assert.deepEqual(capture.suites, [
    [15, 4100],
    [8, 1],
    [0, 300],
  ]);
  const coupee = uneSeule(
    messagesSpi([
      [15, 100],
      [15, 5],
    ]),
  );
  assert.equal(coupee.capture.defaut, 'reglage');
});

test('SPI: the setting read in CR1, unknown when the SPI is not enabled', () => {
  const reglage = (cr1) => uneSeule(messagesSpi([[8, 10]], cr1)).capture.reglage;
  assert.deepEqual(reglage(0x36c), { polarite: 0, phase: 0, msb: true, horloge: 1000000 });
  assert.deepEqual(reglage(0x36d), { polarite: 0, phase: 1, msb: true, horloge: 1000000 });
  assert.deepEqual(reglage(0x36e), { polarite: 1, phase: 0, msb: true, horloge: 1000000 });
  assert.equal(reglage(0x3ec).msb, false);
  for (let br = 0; br < 8; br++) assert.equal(reglage(0x344 | (br << 3)).horloge, 32000000 >> br);
  assert.equal(reglage(0), null);
  assert.equal(reglage(0x36c & ~0x40), null);
  // A header that lost its number.
  assert.equal(reglage('0'), null);
  assert.equal('reglage' in uneSeule(messages([[3, 5]])).capture, false);
});

// The clock of 4 MHz is not seen at 4 MHz: only its setting tells that it may have run.
test('SPI: closed by its line, too fast to be seen: the setting before the line', () => {
  const lu = (entete, mots = [[0, 50]]) => {
    const [debut, ...reste] = messagesSpi(mots);
    return uneSeule([{ ...debut, s: 0, cr1: 0, ...entete }, ...reste]).capture.reglage;
  };
  assert.equal(lu({ cr1_debut: 0x35c })?.horloge, 4000000);
  assert.equal(lu({ cr1_debut: 0x344 })?.horloge, 32000000);
  // Slower, its clock would show: the line exchanged nothing.
  assert.equal(lu({ cr1_debut: 0x364 }), null);
  assert.equal(lu({ cr1_debut: 0 }), null);
  // A clock is seen: the line may have set the SPI again.
  const horloge = Array.from({ length: 32 }, (_, i) => [i % 2, 2]);
  assert.equal(lu({ cr1_debut: 0x35c }, horloge), null);
  assert.equal(lu({ cr1_debut: 0x35c, cr1: 0x36c }).horloge, 1000000);
});

test('SPI: without the end of the line, only a setting that both readings allow', () => {
  const lu = (entete) => {
    const [debut, ...reste] = messagesSpi([[8, 10]]);
    return uneSeule([{ ...debut, ...entete }, ...reste]).capture.reglage;
  };
  const sans = (cr1_debut, cr1) => lu({ s: 1, cr1_debut, cr1 });
  const reglee = lu({ cr1: 0x36c });
  assert.deepEqual(sans(0x36c, 0x36c), reglee);
  assert.deepEqual(sans(0x36c, 0), reglee);
  assert.deepEqual(sans(0, 0x36c), reglee);
  assert.equal(sans(0, 0), null);
  // Opened and not used when the capture starts: set, but not enabled yet.
  assert.deepEqual(sans(0x32c, 0x36c), reglee);
  assert.deepEqual(sans(0x32c, 0), reglee);
  assert.deepEqual(sans(0x32c, 0x32c), reglee);
  assert.equal(sans(0x32c, 0x3ec), null);
  assert.equal(sans(0x32c, 0x36e), null);
  // At the end, only an enabled SPI counts: set again without a transfer, it has sent nothing.
  assert.deepEqual(sans(0x32c, 0x3ac), reglee);
  assert.equal(sans(0, 0x32c), null);
  assert.equal(lu({ s: 0, cr1_debut: 0x32c, cr1: 0x32c }), null);
  assert.equal(sans(0x36c, 0x3ec), null);
  assert.equal(sans(0x36d, 0x36c), null);
  // The end of the line was seen: what was set before it does not matter.
  assert.deepEqual(lu({ s: 0, cr1_debut: 0x3ec, cr1: 0x36c }), reglee);
});
