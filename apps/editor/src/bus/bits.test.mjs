import { test } from 'node:test';
import assert from 'node:assert/strict';
import { borner, cases, decouper, fenetre, schema } from './bits.mjs';
import { decoderI2c } from './i2c.mjs';
import { decoderJacdac, enEchanges } from './jacdac.mjs';
import { decoderSerie } from './serie.mjs';
import { crc16, trame as fabriquer } from '../simulateur/puces/ligneJacdac.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import lecture from './captures/lecture-v1c.json' with { type: 'json' };
import absente from './captures/absente-v1c.json' with { type: 'json' };
import jacdac from './captures/jacdac-lecture-v1c.json' with { type: 'json' };
import bonjour from './captures/serie-bonjour-v1c.json' with { type: 'json' };
import spiMode0 from './captures/spi-mode0-v1c.json' with { type: 'json' };
import spiMode3 from './captures/spi-mode3-v1c.json' with { type: 'json' };
import spiLigne from './captures/spi-ligne-v1c.json' with { type: 'json' };
import spiDeux from './captures/spi-deux-v1c.json' with { type: 'json' };
import spi8MHz from './captures/spi-8mhz-v1c.json' with { type: 'json' };
import { decoderSpi } from './spi.mjs';

const lus = decoderI2c(lecture);
const mesures = lus[8];

const partie = (adresse, sens, octets, accuses) => ({
  adresse,
  sens,
  octets,
  accuses: accuses ?? [true, ...octets.map((_, i) => sens === 'ecriture' || i < octets.length - 1)],
});
// As the simulator gives it: no time in it.
const simule = (parties, plus) => ({
  bus: 'I2CINT',
  origine: 'simule',
  coupe: false,
  parties,
  ...plus,
});
const refusDonnee = simule([partie(0x76, 'ecriture', [0xf4, 0x25], [true, true, false])]);
const refusAdresse = decoderI2c(absente)[0];

// What an exchange must keep once drawn and read again.
const contenu = ({ coupe, douteux, parties }) => ({
  coupe,
  douteux: Boolean(douteux),
  parties: parties.map(({ adresse, sens, octets, accuses }) => ({
    adresse,
    sens,
    octets,
    accuses,
  })),
});
const relu = (suites) => decoderI2c({ suites, frequence: 1e6 }).map(contenu);
const textes = (echange) => cases(echange).map((c) => c.texte);

// The levels, one per point.
const points = (suites) => suites.flatMap(([niveau, n]) => Array(n).fill(niveau));
// SDA at each rise of SCL from one point to another, the first one being a rise.
const bitsLus = (suites, [de, a]) => {
  const p = points(suites);
  return p.slice(de, a).flatMap((niveau, i) => {
    const montee = niveau & 1 && (i === 0 || !(p[de + i - 1] & 1));
    return montee ? [niveau >> 1] : [];
  });
};

// Each byte and each bit of the exchange has its place in the signal, where it reads.
function verifierReperes(echange, { suites, reperes }) {
  const octets = cases(echange).filter((c) => c.bits);
  assert.ok(octets.length > 0);
  assert.equal(Object.keys(reperes).length, octets.length * 10);
  const p = points(suites);
  let avant = 0;
  for (const { partie, rang, bits } of octets) {
    const [de, a] = reperes[`${partie}:${rang}`];
    assert.ok(de >= avant && a <= p.length);
    assert.deepEqual(bitsLus(suites, [de, a]), bits);
    bits.forEach((bit, i) => {
      const [debut, fin] = reperes[`${partie}:${rang}:${i}`];
      assert.ok(debut >= de && fin <= a && fin > debut);
      assert.ok(p.slice(debut, fin).every((niveau) => niveau === 1 + 2 * bit));
      assert.ok(!(p[debut - 1] & 1) && !(p[fin] & 1));
    });
    avant = a;
  }
}

test('the boxes of a reading of 8 bytes', () => {
  const c = cases(mesures);
  assert.deepEqual(textes(mesures).slice(0, 5), ['D', '0x76 É', '0xF7', 'D', '0x76 L']);
  assert.equal(c.at(-1).texte, 'A');
  assert.equal(c.length, 14);
  assert.deepEqual(
    c.map((x) => x.genre),
    ['debut', 'adresse', 'octet', 'debut', 'adresse', ...Array(8).fill('octet'), 'arret'],
  );
  assert.deepEqual(
    c.slice(0, 6).map((x) => [x.partie, x.rang]),
    [
      [0, -1],
      [0, 0],
      [0, 1],
      [1, -1],
      [1, 0],
      [1, 1],
    ],
  );
  assert.deepEqual([c.at(-1).partie, c.at(-1).rang], [1, 9]);
});

test('the nine bits of a byte, the acknowledge at 0', () => {
  const c = cases(mesures);
  assert.deepEqual(c[2].bits, [1, 1, 1, 1, 0, 1, 1, 1, 0]);
  // 0x76, then 0 to write and 1 to read.
  assert.deepEqual(c[1].bits, [1, 1, 1, 0, 1, 1, 0, 0, 0]);
  assert.deepEqual(c[4].bits, [1, 1, 1, 0, 1, 1, 0, 1, 0]);
  assert.ok(c.filter((x) => x.genre === 'debut' || x.genre === 'arret').every((x) => !x.bits));
});

test('the last byte read is not acknowledged: the end', () => {
  const dernier = cases(mesures).at(-2);
  assert.equal(dernier.texte, '0x89 fin');
  assert.equal(dernier.bits[8], 1);
  assert.equal(textes(mesures).filter((t) => t.endsWith('fin')).length, 1);
});

test('the box of the last byte read says that it ends the reading', () => {
  assert.deepEqual(
    cases(mesures).flatMap((c, i) => (c.fin ? [i] : [])),
    [12],
  );
  assert.ok(cases(refusDonnee).every((c) => !c.fin));
});

test('a refusal is not the end of a reading', () => {
  assert.deepEqual(textes(refusAdresse), ['D', '0x77 É', 'A']);
  assert.equal(cases(refusAdresse)[1].bits[8], 1);
  assert.deepEqual(textes(refusDonnee), ['D', '0x76 É', '0xF4', '0x25', 'A']);
  assert.equal(cases(refusDonnee)[3].bits[8], 1);
  assert.deepEqual(textes(simule([partie(0x77, 'lecture', [], [false])])), ['D', '0x77 L', 'A']);
});

test('a cut exchange has no stop', () => {
  const coupe = simule([partie(0x76, 'ecriture', [0xf7])], { coupe: true });
  assert.deepEqual(textes(coupe), ['D', '0x76 É', '0xF7']);
  assert.deepEqual(textes(simule([], { coupe: true })), ['D']);
});

test('a doubtful exchange and a scan show no byte', () => {
  const vide = { suites: [], reperes: {} };
  for (const e of [{ ...mesures, douteux: true }, simule([], { balayage: [0x76] })]) {
    assert.deepEqual(cases(e), []);
    assert.deepEqual(schema(e), vide);
  }
});

test('the drawing of each exchange reads back as the same one', () => {
  const echanges = [
    ...lus,
    refusAdresse,
    refusDonnee,
    // A repeated start to the same address, then to another one.
    simule([partie(0x76, 'ecriture', [0xf4]), partie(0x76, 'ecriture', [0x00])]),
    simule([partie(0x76, 'ecriture', [0xff]), partie(0x29, 'lecture', [0x00, 0xff])]),
    simule([partie(0x77, 'ecriture', [], [false]), partie(0x76, 'lecture', [0x01])]),
    simule([partie(0x76, 'ecriture', [])]),
    simule([partie(0x76, 'ecriture', [0xf7])], { coupe: true }),
    simule([], { coupe: true }),
  ];
  for (const e of echanges) assert.deepEqual(relu(schema(e).suites), [contenu(e)]);
});

test('the drawing marks each byte and each bit', () => {
  for (const e of [mesures, refusAdresse, refusDonnee]) verifierReperes(e, schema(e));
});

test('the drawing is regular: it says nothing of the times', () => {
  assert.deepEqual(schema(mesures), schema(simule(contenu(mesures).parties)));
  const { reperes } = schema(mesures);
  const largeurs = Object.keys(reperes)
    .filter((cle) => cle.split(':').length === 2)
    .map((cle) => reperes[cle][1] - reperes[cle][0]);
  assert.equal(new Set(largeurs).size, 1);
});

test('the window of a measured exchange holds it and no byte of a neighbour', () => {
  for (const e of lus) {
    const f = fenetre(lecture, e);
    assert.deepEqual(relu(f.suites), [contenu(e)]);
    verifierReperes(e, f);
    const total = points(f.suites).length;
    assert.equal(f.duree, (total * 1e6) / lecture.frequence);
    // The exchange and at most 5 % of it on each side.
    assert.ok(f.duree >= e.fin - e.debut && f.duree <= (e.fin - e.debut) * 1.1 + 1);
  }
});

// Drawings put end to end, as a capture.
const capture = (...suites) => ({ suites: suites.flat(), frequence: 1e6 });

test('the margin stops before a close neighbour', () => {
  const long = simule([partie(0x76, 'lecture', Array(20).fill(0x55))]);
  const c = capture(schema(refusDonnee).suites, schema(long).suites, schema(refusDonnee).suites);
  const milieu = decoderI2c(c)[1];
  const f = fenetre(c, milieu);
  assert.deepEqual(relu(f.suites), [contenu(long)]);
  // The bus at rest on both sides, and nothing of another exchange.
  assert.equal(f.suites[0][0], 3);
  assert.equal(f.suites.at(-1)[0], 3);
});

test('a window that touches the start or the end of the capture', () => {
  const [[, repos], ...suite] = schema(refusDonnee).suites;
  const tout = capture([[3, 1]], suite.slice(0, -1), [[3, 1]]);
  assert.ok(repos > 1);
  const [e] = decoderI2c(tout);
  assert.deepEqual(fenetre(tout, e).suites, tout.suites);
  // Cut: the capture ends in the middle of the second byte.
  const { suites, reperes } = schema(refusDonnee);
  const coupee = capture(enSuites(points(suites).slice(0, reperes['0:2:4'][1])));
  const [c] = decoderI2c(coupee);
  assert.equal(c.coupe, true);
  const f = fenetre(coupee, c);
  assert.deepEqual(f.suites, coupee.suites);
  verifierReperes(c, f);
});

function enSuites(niveaux) {
  const suites = [];
  for (const niveau of niveaux) {
    if (suites.at(-1)?.[0] === niveau) suites.at(-1)[1]++;
    else suites.push([niveau, 1]);
  }
  return suites;
}

test('no window without times', () => {
  assert.equal(fenetre(lecture, refusDonnee), null);
  assert.equal(fenetre(lecture, simule([], { balayage: [0x76], origine: 'mesure' })), null);
});

test('a doubtful exchange has its signal, without any mark', () => {
  const f = fenetre(lecture, { ...mesures, douteux: true });
  assert.deepEqual(f.suites, fenetre(lecture, mesures).suites);
  assert.deepEqual(f.reperes, {});
});

test('the texts of the boxes are those of the dictionary', () => {
  const { debut, arret, ecriture, lecture: lu, fin } = T.cases;
  assert.deepEqual(textes(mesures).slice(0, 2), [debut, `0x76 ${ecriture}`]);
  assert.deepEqual(textes(mesures).slice(4, 5), [`0x76 ${lu}`]);
  assert.deepEqual(textes(mesures).slice(-2), [`0x89 ${fin}`, arret]);
});

test('an exchange cut just after its start keeps its falling edge', () => {
  const coupee = capture([
    [3, 50],
    [1, 4],
    [0, 2],
  ]);
  const [c] = decoderI2c(coupee);
  assert.ok(c.fin - c.debut < 10);
  const f = fenetre(coupee, c);
  assert.deepEqual(f.suites, [
    [3, 1],
    [1, 4],
    [0, 2],
  ]);
});

test('the margin is 5 % of the exchange on each side, when the bus is at rest', () => {
  const long = simule([partie(0x76, 'lecture', Array(20).fill(0x55))]);
  const [[, avant], ...suite] = schema(long).suites;
  const [dernier, apres] = suite.pop();
  assert.ok(dernier === 3 && avant > 0 && apres > 0);
  const c = capture([[3, 1000]], suite, [[3, 1000]]);
  const [e] = decoderI2c(c);
  const marge = Math.round((e.fin - e.debut) * 0.05);
  assert.ok(marge > 10);
  const { suites } = fenetre(c, e);
  assert.deepEqual(
    [suites[0], suites.at(-1)],
    [
      [3, marge],
      [3, marge],
    ],
  );
});

test('the window goes through the capture a few times, not once for each byte', () => {
  const long = simule([partie(0x76, 'lecture', Array(200).fill(0x55))]);
  const c = capture(schema(long).suites);
  const [e] = decoderI2c(c);
  let parcours = 0;
  const { suites } = c;
  c.suites = {
    reduce: (...args) => (parcours++, suites.reduce(...args)),
    *[Symbol.iterator]() {
      parcours++;
      yield* suites;
    },
  };
  verifierReperes(e, fenetre(c, e));
  assert.ok(parcours <= 5, `${parcours} times`);
});

test('a long transfer is cut after its first data bytes, on the signal too', () => {
  const long = simule([
    partie(0x76, 'ecriture', [0xf7, 0x00]),
    partie(0x76, 'lecture', Array(20).fill(0x55)),
  ]);
  assert.deepEqual(borner(long, 22), { court: long, total: null });
  const c = capture(schema(long).suites);
  const [mesure] = decoderI2c(c);
  const { court, total } = borner(mesure, 5);
  assert.equal(total, 22);
  assert.deepEqual(textes(court), [
    'D',
    '0x76 É',
    '0xF7',
    '0x00',
    'D',
    '0x76 L',
    '0x55',
    '0x55',
    '0x55',
  ]);
  const f = fenetre(c, court);
  verifierReperes(court, f);
  // The window stops with the last byte kept.
  assert.equal(points(f.suites).length, f.reperes['1:3'][1]);
});

test('a doubtful exchange is not cut: nothing of it is drawn byte by byte', () => {
  const long = simule([partie(0x76, 'lecture', Array(100).fill(0x55))], { douteux: true });
  assert.deepEqual(borner(long, 64), { court: long, total: null });
});

const message = (octets, plus) => ({
  bus: 'SERIE',
  origine: 'mesure',
  coupe: false,
  ...plus,
  parties: [{ sens: 'ecriture', octets }],
});

test('a serial message has one box for each character, with its bytes', () => {
  const c = cases(message([0xc3, 0x89, 0x74, 0x20, 0xff, 0x0d, 0x0a]));
  assert.deepEqual(
    c.map((x) => [x.texte, x.octets, x.partie, x.rang]),
    [
      ['É', [0xc3, 0x89], 0, 0],
      ['t', [0x74], 0, 2],
      ['espace', [0x20], 0, 3],
      ['0xFF', [0xff], 0, 4],
      ['\\r', [0x0d], 0, 5],
      ['\\n', [0x0a], 0, 6],
    ],
  );
  assert.ok(c.every((x) => x.genre === 'caractere'));
});
test('the bits of each byte: start at 0, the lightest first, stop at 1', () => {
  const [e, t] = cases(message([0xc3, 0x89, 0x74]));
  assert.deepEqual(t.bits, [[0, 0, 0, 1, 0, 1, 1, 1, 0, 1]]);
  assert.deepEqual(e.bits, [
    [0, 1, 1, 0, 0, 0, 0, 1, 1, 1],
    [0, 1, 0, 0, 1, 0, 0, 0, 1, 1],
  ]);
});
test('a doubtful serial message has no box, a cut one has those it received', () => {
  assert.deepEqual(cases(message([0x61], { douteux: true })), []);
  assert.deepEqual(cases(message([0x61], { coupe: true })).length, 1);
  assert.deepEqual(cases(message([], { coupe: true })), []);
});

// TX (mask 2) at the middle of each bit of a byte of a serial message.
const lusSerie = (suites, reperes, rang) => {
  const p = points(suites);
  return Array.from({ length: 10 }, (_, i) => {
    const [de, a] = reperes[`0:${rang}:${i}`];
    return p[Math.floor((de + a) / 2)] & 2 ? 1 : 0;
  });
};
const dixBits = (octet) => [0, ...Array.from({ length: 8 }, (_, i) => (octet >> i) & 1), 1];

// The ten bits of each byte, of equal width, between the marks of their byte.
function verifierSerie(echange, { suites, reperes }) {
  const { octets } = echange.parties[0];
  assert.equal(Object.keys(reperes).length, octets.length * 11);
  let avant = 0;
  octets.forEach((octet, rang) => {
    const [de, a] = reperes[`0:${rang}`];
    assert.ok(de >= avant && a > de);
    const largeur = (a - de) / 10;
    for (let i = 0; i < 10; i++) {
      const [debut, fin] = reperes[`0:${rang}:${i}`];
      assert.ok(Math.abs(debut - (de + i * largeur)) < 1e-6, `start of ${rang}:${i}`);
      assert.ok(Math.abs(fin - debut - largeur) < 1e-6, `width of ${rang}:${i}`);
    }
    assert.deepEqual(lusSerie(suites, reperes, rang), dixBits(octet));
    avant = a;
  });
}

test('the drawing of a serial message: TX alone, at rest before and after', () => {
  const echange = message([0xc3, 0x89, 0x0d, 0x0a], { origine: 'simule' });
  const trace = schema(echange);
  verifierSerie(echange, trace);
  assert.ok(trace.suites.every(([niveau]) => niveau === 0 || niveau === 2));
  assert.equal(trace.suites[0][0], 2);
  assert.equal(trace.suites.at(-1)[0], 2);
  // What is drawn reads back as the same bytes.
  const [relue] = decoderSerie({ suites: trace.suites, frequence: 4 * 115200 });
  assert.deepEqual(relue.parties[0].octets, echange.parties[0].octets);
});

test('a long serial message is cut between two characters', () => {
  const long = message([...Array(63).fill(0x61), 0xc3, 0x89, 0x62], { origine: 'simule' });
  const { court, total } = borner(long, 64);
  assert.equal(total, 66);
  assert.equal(court.parties[0].octets.length, 63);
  assert.equal(court.coupe, true);
  assert.equal(cases(court).length, 63);
  assert.deepEqual(borner(long, 66), { court: long, total: null });
});

test('the window of a measured serial message, whatever RX does', () => {
  const [mesure] = decoderSerie(bonjour);
  const f = fenetre(bonjour, mesure);
  verifierSerie(mesure, f);
  assert.ok(f.suites.every(([niveau]) => niveau === 0 || niveau === 2));
  assert.equal(f.suites[0][0], 2);
  assert.equal(f.suites.at(-1)[0], 2);
  // A margin on each side of the message.
  assert.ok(f.reperes['0:0'][0] > 0);
  assert.ok(f.reperes[`0:${mesure.parties[0].octets.length - 1}`][1] < points(f.suites).length);
  assert.ok(f.duree >= mesure.fin - mesure.debut);
  // RX (mask 1) at 0 all along: the same window.
  const sansRx = { ...bonjour, suites: enSuites(points(bonjour.suites).map((n) => n & 2)) };
  assert.deepEqual(fenetre(sansRx, mesure), f);
});

test('a long measured serial message stops its window with the last byte drawn', () => {
  const [mesure] = decoderSerie(bonjour);
  const { court } = borner(mesure, 4);
  assert.equal(court.parties[0].reperes.length, 4);
  assert.equal(court.fin, mesure.parties[0].reperes[3][1]);
  verifierSerie(court, fenetre(bonjour, court));
});

test('the box of an invisible character shows its code', () => {
  const boites = cases(message([...Buffer.from('a\u202E\u00A0👨\u200D👩')]));
  assert.deepEqual(
    boites.map((c) => c.texte),
    ['a', 'U+202E', 'U+00A0', '👨', 'U+200D', '👩'],
  );
});

const JD_LUMIERE = { e031165675cb77ef: [0x17dc9a1c] };
const [jdLecture] = decoderJacdac(jacdac, { modules: JD_LUMIERE });

test('the boxes of the two frames of a Jacdac reading', () => {
  const boites = cases(jdLecture);
  const question = boites.filter((c) => c.partie === 0);
  const reponse = boites.filter((c) => c.partie === 1);
  assert.deepEqual(
    question.map((c) => [c.genre, c.rang, c.octets.length]),
    [
      ['controle', 0, 2],
      ['taille', 2, 1],
      ['drapeaux', 3, 1],
      ['module', 4, 8],
      ['taille', 12, 1],
      ['service', 13, 1],
      ['commande', 14, 2],
    ],
  );
  assert.deepEqual(
    question.slice(1).map((c) => c.texte),
    ['4', '0x01', 'e031', '0', '1', '0x1101'],
  );
  assert.deepEqual(
    reponse.slice(7).map((c) => [c.genre, c.nom, c.texte, c.rang, c.octets.length]),
    [
      ['valeur', 'valeur', '60,9 %', 16, 2],
      ['remplissage', 'remplissage', '0x00 0x00', 18, 2],
    ],
  );
  // Every byte is in one box.
  for (const [k, liste] of [question, reponse].entries()) {
    assert.deepEqual(
      liste.flatMap((c) => c.octets),
      jdLecture.parties[k].octets,
    );
  }
});

test('a packet longer than its right frame: its bytes are still shown, one by one', () => {
  const id = [0xab, 0xcd, 0, 0, 0, 0, 0, 1];
  const court = { index: 1, commande: 0x1101, charge: [7] };
  const long = { index: 1, commande: 0x1103, charge: [1, 2, 3, 4] };
  for (const [paquets, taille, avant] of [
    [[long], 12, []],
    [[court, long], 20, ['taille', 'service', 'commande', 'valeur', 'remplissage']],
  ]) {
    const octets = [...fabriquer(Uint8Array.from(id), 0, paquets)];
    octets[taille] = 200;
    const crc = crc16(octets, 2, octets.length);
    octets.splice(0, 2, crc & 0xff, crc >> 8);
    const [e] = enEchanges([{ octets, juste: true, coupe: false }]);
    const boites = cases(e);
    assert.deepEqual(
      boites.flatMap((c) => c.octets),
      octets,
    );
    assert.deepEqual(
      boites.slice(4).map((c) => c.genre),
      [...avant, ...Array(8).fill('octet')],
    );
    assert.ok(schema(e).reperes[`0:${octets.length - 1}`]);
  }
});

test('the bits of a Jacdac byte, as sent: start, the lightest first, stop', () => {
  const [commande] = cases(jdLecture).filter((c) => c.genre === 'commande');
  assert.deepEqual(commande.octets, [0x01, 0x11]);
  assert.deepEqual(commande.bits, [
    [0, 1, 0, 0, 0, 0, 0, 0, 0, 1],
    [0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  ]);
});

test('a wrong or cut Jacdac frame shows its bytes, and nothing that they would mean', () => {
  const { octets } = jdLecture.parties[1];
  for (const coupe of [false, true]) {
    const [e] = enEchanges([{ octets, juste: false, coupe }], { modules: JD_LUMIERE });
    const boites = cases(e);
    assert.equal(boites.length, octets.length);
    assert.ok(boites.every((c) => c.genre === 'octet' && /^0x[0-9A-F]{2}$/.test(c.texte)));
  }
});

// The marks of a Jacdac exchange are where its bits have their level.
function verifierJacdac(echange, { suites, reperes }) {
  const p = points(suites);
  assert.ok(suites.every(([niveau]) => niveau === 0 || niveau === 1));
  echange.parties.forEach(({ octets }, partie) =>
    octets.forEach((octet, rang) => {
      assert.ok(reperes[`${partie}:${rang}`]);
      const bits = [0, ...Array.from({ length: 8 }, (_, k) => (octet >> k) & 1), 1];
      bits.forEach((bit, i) => {
        const [de, a] = reperes[`${partie}:${rang}:${i}`];
        assert.equal(p[Math.floor(de + (a - de) * 0.4)], bit, `${partie}:${rang}:${i}`);
      });
    }),
  );
}

test('the drawing of a simulated Jacdac exchange reads back as the same frames', () => {
  const trames = jdLecture.parties.map(({ octets }) => ({ octets, juste: true, coupe: false }));
  const [simule] = enEchanges(trames, { modules: JD_LUMIERE, origine: 'simule' });
  const trace = schema(simule);
  verifierJacdac(simule, trace);
  assert.equal('duree' in trace, false);
  const [relu] = decoderJacdac({ suites: trace.suites, frequence: 4e6 }, { modules: JD_LUMIERE });
  assert.deepEqual(
    relu.parties.map((p) => p.octets),
    simule.parties.map((p) => p.octets),
  );
  assert.equal(fenetre(jacdac, simule), null);
});

test('the window of a measured Jacdac exchange, whatever the other lines do', () => {
  const f = fenetre(jacdac, jdLecture);
  verifierJacdac(jdLecture, f);
  assert.equal(f.suites[0][0], 1);
  assert.equal(f.suites.at(-1)[0], 1);
  assert.ok(f.duree >= jdLecture.fin - jdLecture.debut);
  const autres = { ...jacdac, suites: jacdac.suites.map(([niveau, n]) => [niveau | 2, n]) };
  assert.deepEqual(fenetre(autres, jdLecture), f);
});

test('a Jacdac exchange is never shortened: its frames are short', () => {
  assert.deepEqual(borner(jdLecture, 4), { court: jdLecture, total: null });
});

test('of a long Jacdac value, the first bytes alone have their bits; the header has them all', () => {
  const charge = Array.from({ length: 225 }, (_, i) => i);
  const id = Uint8Array.of(0xe0, 0x31, 0, 0, 0, 0, 0, 1);
  const octets = [...fabriquer(id, 3, [{ index: 1, commande: 0x2002, charge }])];
  const [e] = enEchanges([{ octets, juste: true, coupe: false }], { origine: 'simule' });
  assert.deepEqual(borner(e, 64), { court: e, total: null });
  const boites = cases(e, 24);
  assert.deepEqual(
    boites.flatMap((c) => c.octets),
    octets,
  );
  const [valeur] = boites.filter((c) => c.genre === 'valeur');
  assert.deepEqual([valeur.bits.length, valeur.omis], [24, 201]);
  assert.ok(boites.every((c) => c === valeur || (c.bits.length === c.octets.length && !c.omis)));
  const { suites, reperes } = schema(e, 24);
  assert.ok(reperes['0:39'] && !reperes['0:40'], 'the header, then 24 bytes of the value');
  assert.ok(reperes[`0:${octets.length - 1}`], 'and what comes after it');
  assert.ok(suites.length < 500);
  // Short enough: the same as without a limit.
  assert.deepEqual(cases(jdLecture, 24), cases(jdLecture));
});

test('a long frame that is wrong is bounded too: its first bytes, and how many others it has', () => {
  const charge = Array.from({ length: 236 }, (_, i) => i);
  const octets = [
    ...fabriquer(Uint8Array.of(0xe0, 0x31, 0, 0, 0, 0, 0, 1), 0, [
      { index: 1, commande: 0x1002, charge },
    ]),
  ];
  octets[60] ^= 1;
  for (const coupe of [false, true]) {
    const [e] = enEchanges([{ octets, juste: false, coupe }], { origine: 'simule' });
    const boites = cases(e, 24);
    assert.equal(boites.length, 24);
    assert.ok(boites.every((c) => c.genre === 'octet'));
    assert.deepEqual(
      boites.map((c) => c.omis),
      [...Array(23).fill(undefined), octets.length - 24],
    );
    assert.equal(cases(e).length, octets.length);
    assert.ok(cases(e).every((c) => !c.omis));
  }
});

// An exchange of the SPI bus: two rows of bytes, sent and received, on the same clock.
const SCK = 1;
const MISO = 2;
const MOSI = 4;
const CS = 8;
const spi = (capture) => decoderSpi(capture, { reglage: capture.reglage });
const spiSimule = (envoyes, recus, plus) => ({
  bus: 'SPIEXT',
  origine: 'simule',
  selection: true,
  coupe: false,
  ...plus,
  parties: [{ sens: 'double', envoyes, recus }],
});
const reglage = (polarite, phase, msb = true) => ({ polarite, phase, msb, horloge: 1e6 });

test('SPI: a box for each byte, with what is sent and what is received', () => {
  const boites = cases(spiSimule([0x53, 0x05], [0x00, 0x41]));
  assert.deepEqual(
    boites.map(({ genre, partie, rang, texte, recu }) => [genre, partie, rang, texte, recu]),
    [
      ['octet', 0, 0, '0x53', '0x00'],
      ['octet', 0, 1, '0x05', '0x41'],
    ],
  );
  assert.deepEqual(
    boites.map(({ signe, signeRecu }) => [signe, signeRecu]),
    [
      ['S', undefined],
      [undefined, 'A'],
    ],
  );
  // The heaviest bit first, as they go.
  assert.deepEqual(boites[0].bits, [0, 1, 0, 1, 0, 0, 1, 1]);
  assert.deepEqual(boites[1].bitsRecus, [0, 1, 0, 0, 0, 0, 0, 1]);
  const [lourd] = cases(spiSimule([0x05], [0x80], { reglage: reglage(0, 0, false) }));
  assert.deepEqual(lourd.bits, [1, 0, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(lourd.bitsRecus, [0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(cases(spiSimule([], [], { douteux: true })), []);
});

test('SPI: the drawing reads back as the same bytes, in every mode', () => {
  const envoyes = [0x53, 0x00, 0xff, 0xa5];
  const recus = [0x01, 0x80, 0x5a, 0xff];
  for (const [polarite, phase, msb] of [
    [0, 0, true],
    [0, 1, true],
    [1, 0, true],
    [1, 1, false],
  ]) {
    for (const selection of [true, false]) {
      const r = reglage(polarite, phase, msb);
      const { suites, reperes } = schema(spiSimule(envoyes, recus, { selection, reglage: r }));
      // At 4 MHz, as a capture: a clock of 1 MHz.
      const [e, ...reste] = decoderSpi({ suites, frequence: 4e6 }, { reglage: r });
      assert.equal(reste.length, 0);
      assert.deepEqual([e.parties[0].envoyes, e.parties[0].recus], [envoyes, recus]);
      assert.equal(e.selection, selection);
      // At rest at both ends: the clock at its idle level, nothing selected.
      for (const [niveau] of [suites[0], suites.at(-1)]) {
        assert.equal(niveau & (SCK | CS), CS | (polarite ? SCK : 0));
      }
      for (let rang = 0; rang < 4; rang++) {
        const [de, a] = reperes[`0:${rang}`];
        assert.deepEqual([de, a], [reperes[`0:${rang}:0`][0], reperes[`0:${rang}:7`][1]]);
        for (let i = 0; i < 8; i++) {
          const [montee, descente] = reperes[`0:${rang}:${i}`];
          const [niveau] = decouper(suites, montee, descente)[0];
          const bit = msb ? 7 - i : i;
          assert.equal(Boolean(niveau & SCK), !polarite, 'the clock is away from its idle level');
          assert.equal(Boolean(niveau & MOSI), Boolean((envoyes[rang] >> bit) & 1));
          assert.equal(Boolean(niveau & MISO), Boolean((recus[rang] >> bit) & 1));
        }
      }
    }
  }
});

test('SPI: a simulated exchange without settings is drawn in mode 0, and has no window', () => {
  const e = spiSimule([0x53], [0x00]);
  const { reperes, suites } = schema(e);
  assert.ok(reperes['0:0:7']);
  assert.equal(suites[0][0], CS);
  assert.equal(fenetre(spiMode0, e), null);
});

// The pulses of the clock of each byte: eight, and they give the byte back.
function verifierSpi(echange, { suites, reperes }, reglage) {
  const { envoyes } = echange.parties[0];
  envoyes.forEach((octet, rang) => {
    const bits = Array.from({ length: 8 }, (_, i) => {
      const [de, a] = reperes[`0:${rang}:${i}`];
      // The level of the data around the edge that reads.
      const front = reglage.phase ? a : de;
      return decouper(suites, front - 1, front)[0][0] & MOSI ? 1 : 0;
    });
    assert.equal(parseInt(bits.join(''), 2), octet);
    assert.deepEqual(reperes[`0:${rang}`], [reperes[`0:${rang}:0`][0], reperes[`0:${rang}:7`][1]]);
  });
}

test('SPI: the window of a measured exchange, with the place of each bit', () => {
  for (const capture of [spiMode0, spiMode3, spiLigne]) {
    const [e] = spi(capture);
    const f = fenetre(capture, e);
    verifierSpi(e, f, capture.reglage);
    assert.ok(f.duree >= e.fin - e.debut);
  }
  // The selection falls and rises in the window, with a level at rest on each side.
  const [e] = spi(spiMode0);
  const { suites } = fenetre(spiMode0, e);
  assert.deepEqual([suites[0][0] & CS, suites[1][0] & CS, suites.at(-1)[0] & CS], [CS, 0, CS]);
});

test('SPI: the margin of a window stops at the next selection', () => {
  const [premier, second] = spi(spiDeux);
  for (const e of [premier, second]) {
    const { suites } = fenetre(spiDeux, e);
    const chutes = suites.filter(([niveau], i) => i && !(niveau & CS) && suites[i - 1][0] & CS);
    assert.equal(chutes.length, 1);
    verifierSpi(e, fenetre(spiDeux, e), spiDeux.reglage);
  }
});

test('SPI: a doubtful exchange shows its signal, without any byte', () => {
  const [e] = spi(spi8MHz);
  assert.deepEqual(cases(e), []);
  const f = fenetre(spi8MHz, e);
  assert.deepEqual(f.reperes, {});
  assert.ok(f.suites.length > 2);
});

test('SPI: a long transfer is drawn up to its first bytes', () => {
  const octets = Array.from({ length: 300 }, (_, i) => i % 256);
  const long = spiSimule(octets, octets);
  const { court, total } = borner(long, 64);
  assert.equal(total, 300);
  assert.equal(court.coupe, true);
  assert.deepEqual(
    [court.parties[0].envoyes.length, court.parties[0].recus.length, cases(court).length],
    [64, 64, 64],
  );
  // Cut: the selection does not rise.
  assert.equal(schema(court).suites.at(-1)[0] & CS, 0);
  const short = spiSimule([1], [2]);
  assert.deepEqual(borner(short, 64), { court: short, total: null });
  const [mesure] = spi(spiMode0);
  const coupe = borner(mesure, 2).court;
  assert.equal(coupe.parties[0].reperes.length, 2);
  assert.equal(coupe.fin, mesure.parties[0].reperes[1][1]);
  assert.ok(fenetre(spiMode0, coupe).reperes['0:1:7']);
});

test('SPI: the drawing of a continuation starts with the selection still low', () => {
  const debut = (plus) => schema(spiSimule([1], [1], plus)).suites[0];
  assert.equal(debut({})[0] & CS, CS);
  assert.equal(debut({ reprise: true })[0] & CS, 0);
  // Without selection, it stays high.
  assert.equal(debut({ reprise: true, selection: false })[0] & CS, CS);
  const { suites } = schema(spiSimule([1], [1], { reprise: true, coupe: true }));
  assert.ok(suites.every(([niveau]) => !(niveau & CS)));
});
