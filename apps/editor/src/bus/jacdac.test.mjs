// The captures jacdac-*-v1c.json were taken on a real V1c, reduced to PB7, while a program read
// the light sensor: a whole reading, a question whose reply is not there, and a capture that
// starts in the middle of a frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerAssembleur, decoderJacdac, enEchanges, enTrames } from './jacdac.mjs';
import { trame as fabriquer } from '../simulateur/puces/ligneJacdac.mjs';
import lecture from './captures/jacdac-lecture-v1c.json' with { type: 'json' };
import sansReponse from './captures/jacdac-sans-reponse-v1c.json' with { type: 'json' };
import milieu from './captures/jacdac-milieu-v1c.json' with { type: 'json' };

const LUMIERE = 'e031165675cb77ef';
const LUMIERE_CLASSE = 0x17dc9a1c;
const BOUTON = '5bed000000000001';
const modules = { [LUMIERE]: [LUMIERE_CLASSE], [BOUTON]: [0x1473a263] };
const CMD = 1;
const ACK = 2;
const DIFFUSION = 4;
const MESURE = 0x1101;

const idDe = (hexa) => Uint8Array.from(Buffer.from(hexa, 'hex'));
const octets = (id, drapeaux, index, commande, charge = []) => [
  ...fabriquer(idDe(id), drapeaux, [{ index, commande, charge }]),
];
const plusieurs = (id, ...liste) => ({
  octets: [
    ...fabriquer(
      idDe(id),
      0,
      liste.map(([index, commande, charge = []]) => ({ index, commande, charge })),
    ),
  ],
  juste: true,
  coupe: false,
});
const juste = (...de) => ({ octets: octets(...de), juste: true, coupe: false });
const crcDe = ({ octets: [bas, haut] }) => bas | (haut << 8);

const question = (id = LUMIERE) => juste(id, CMD, 1, MESURE);
const reponse = (id = LUMIERE, charge = [0x0e, 0xed]) => juste(id, 0, 1, MESURE, charge);
const reglage = (valeur, id = LUMIERE) => juste(id, CMD | ACK, 1, 0x2001, [valeur]);
const accuse = (de, id = LUMIERE) => juste(id, 0, 0x3f, crcDe(de));
const evenement = (compteur, code = 1, id = BOUTON) =>
  juste(id, 0, 1, 0x8000 | (compteur << 8) | code);
const annonce = (redemarrages, id = BOUTON) =>
  juste(id, 0, 0, 0, [redemarrages, 3, 0, 0, 0x63, 0xa2, 0x73, 0x14]);
const arretAlimentation = juste('5ac9a41faaaaaaaa', CMD | DIFFUSION, 0x3d, 0x80);

// PB7, one level per point: each frame between two breaks, its bytes at 1 Mbit/s, the lightest bit
// first. ecart: the error of the clock of the sender. bas: how long the line stays low for a run
// of zeros of one bit; longer runs are shortened as much. fin: µs after which the capture stops.
function signal(trames, { frequence = 4e6, ecart = 0, bas = 1, phase = 0, fin = Infinity } = {}) {
  const suite = []; // [level, end in µs]
  let temps = phase + 100;
  suite.push([1, temps]);
  const poser = (niveau, us) => {
    temps += us;
    if (suite.at(-1)[0] === niveau) suite.at(-1)[1] = temps;
    else suite.push([niveau, temps]);
  };
  const bit = 1 / (1 + ecart);
  for (const liste of trames) {
    poser(0, 13.5);
    poser(1, 57);
    for (const octet of liste) {
      poser(0, bit);
      for (let k = 0; k < 8; k++) poser((octet >> k) & 1, bit);
      poser(1, bit);
    }
    poser(1, 1);
    poser(0, 14);
    poser(1, 200);
  }
  const suites = [];
  let points = 0;
  suite.forEach(([niveau, us]) => {
    // The line comes back up before the end of the last zero.
    const a = Math.min(us - (niveau ? 0 : 1 - bas), fin);
    const n = Math.ceil(a * (frequence / 1e6)) - points;
    if (n > 0) suites.push([niveau, n]);
    points += Math.max(0, n);
  });
  return { frequence, points, duree: (points * 1e6) / frequence, pleine: false, suites };
}

test('a real reading: two right frames', () => {
  const trames = enTrames(lecture);
  assert.deepEqual(
    trames.map((t) => [t.juste, t.coupe, t.octets.length]),
    [
      [true, false, 16],
      [true, false, 20],
    ],
  );
  for (const { debut, fin, octets: lus, reperes } of trames) {
    assert.equal(reperes.length, lus.length);
    assert.ok(debut < reperes[0][0] && reperes.at(-1)[1] <= fin);
    for (const [de, a] of reperes) assert.ok(a > de && a - de <= 10);
  }
  // Its start is that of its break: 5,920 points of idle line at 4 MHz.
  assert.equal(trames[0].debut, 1480);
});

test('a capture that starts in a frame gives nothing for it, then the whole reading', () => {
  const trames = enTrames(milieu);
  assert.deepEqual(
    trames.map((t) => [t.juste, t.coupe]),
    [
      [true, false],
      [true, false],
    ],
  );
  assert.deepEqual(trames[0].octets.slice(12), [0, 1, 0x01, 0x11]);
});

for (const frequence of [4e6, 8e6]) {
  for (const ecart of [-0.01, 0, 0.01]) {
    for (const bas of [1, 0.65]) {
      const quoi = `${frequence / 1e6} MHz, clock ${ecart * 100} %, low bits of ${bas} µs`;
      test(`frames read at ${quoi}`, () => {
        const envoyees = [
          octets(LUMIERE, CMD, 1, MESURE),
          octets(LUMIERE, 0, 1, MESURE, [0, 0xff]),
          octets(BOUTON, 0, 0, 0, [0, 0, 0, 0, 0x55, 0xaa, 0x80, 1]),
        ];
        // The edges fall anywhere between two points.
        for (let phase = 0; phase < 1; phase += 0.07) {
          const trames = enTrames(signal(envoyees, { frequence, ecart, bas, phase }));
          assert.deepEqual(
            trames.map((t) => t.octets),
            envoyees,
          );
          assert.ok(trames.every((t) => t.juste && !t.coupe));
        }
      });
    }
  }
}

test('a frame whose CRC is wrong is not right', () => {
  const faux = octets(LUMIERE, 0, 1, MESURE, [0x0e, 0xed]);
  faux[16] ^= 1;
  const [t] = enTrames(signal([faux]));
  assert.deepEqual([t.juste, t.coupe], [false, false]);
  assert.deepEqual(t.octets, faux);
});

test('a frame too short or longer than its size says is not right', () => {
  const entiere = octets(LUMIERE, 0, 1, MESURE, [1, 2]);
  const trames = enTrames(signal([entiere.slice(0, 8), [...entiere, 0]]));
  assert.deepEqual(
    trames.map((t) => t.juste),
    [false, false],
  );
});

test('a frame that the end of the capture cuts', () => {
  const liste = [octets(LUMIERE, 0, 1, MESURE, [1, 2])];
  const [t, ...reste] = enTrames(signal(liste, { fin: 300 }));
  assert.equal(reste.length, 0);
  assert.deepEqual([t.juste, t.coupe], [false, true]);
  assert.deepEqual(t.octets, liste[0].slice(0, t.octets.length));
  assert.equal(t.fin, 300);
});

test('a frame whole but for its last break is right, and not cut', () => {
  const liste = [octets(LUMIERE, 0, 1, MESURE, [1, 2])];
  const [t] = enTrames(signal(liste, { fin: 100 + 13.5 + 57 + 200 + 5 }));
  assert.deepEqual([t.juste, t.coupe], [true, false]);
});

test('a capture that stops anywhere in the last break of a frame: the frame alone, right', () => {
  const liste = [octets(LUMIERE, 0, 1, MESURE, [1, 2])];
  // Its last break starts here.
  const pause = 100 + 13.5 + 57 + 200 + 1;
  for (const frequence of [4e6, 8e6]) {
    for (let us = 0.25; us < 14; us += 0.25) {
      const trames = enTrames(signal(liste, { frequence, fin: pause + us }));
      assert.deepEqual(
        trames.map((t) => [t.juste, t.coupe, t.octets]),
        [[true, false, liste[0]]],
        `${frequence} Hz, ${us} µs`,
      );
    }
  }
});

test('a line at rest, held low or not there gives nothing', () => {
  for (const suites of [[[1, 5000]], [[0, 5000]], []]) {
    assert.deepEqual(enTrames({ frequence: 4e6, suites }), []);
  }
});

test('a frame after one whose last break is missing is still read', () => {
  const [a, b] = [octets(LUMIERE, CMD, 1, MESURE), octets(LUMIERE, 0, 1, MESURE, [1, 2])];
  const { suites, ...reste } = signal([a, b]);
  // The break that ends the first one, at 14 µs, becomes a line at rest.
  const i = suites.findIndex(([niveau, n]) => !niveau && n === 56);
  suites[i][0] = 1;
  const trames = enTrames({ ...reste, suites });
  assert.deepEqual(
    trames.map((t) => [t.octets, t.juste]),
    [
      [a, true],
      [b, true],
    ],
  );
});

test('only bit 0 of a level counts', () => {
  const autres = { ...lecture, suites: lecture.suites.map(([niveau, n]) => [niveau | 6, n]) };
  assert.deepEqual(enTrames(autres), enTrames(lecture));
});

// Exchanges.

test('a reading: the question and its reply make one exchange', () => {
  const [e, ...reste] = decoderJacdac(lecture, { modules });
  assert.equal(reste.length, 0);
  assert.equal(e.genre, 'lecture');
  assert.deepEqual(
    e.parties.map((p) => p.sens),
    ['ecriture', 'lecture'],
  );
  assert.deepEqual(
    [e.bus, e.origine, e.coupe, e.classe, e.parties[0].adresse],
    ['JACDAC', 'mesure', false, LUMIERE_CLASSE, LUMIERE],
  );
  assert.equal(e.debut, 1480);
  assert.ok(e.fin > e.parties[1].reperes.at(-1)[1]);
  assert.equal('modules' in e, false);
});

test('a measured reply says how long after its question it came, whatever is between', () => {
  const [e] = decoderJacdac(lecture, { modules });
  const [avant, apres] = enTrames(lecture);
  assert.equal(e.delai, apres.debut - avant.fin);
  assert.ok(e.delai > 100 && e.delai < 1000, `${e.delai} µs`);
  const [seule] = decoderJacdac(sansReponse, { modules });
  assert.equal('delai' in seule, false);
});

test('a question without its reply', () => {
  const [e, ...reste] = decoderJacdac(sansReponse, { modules });
  assert.equal(reste.length, 0);
  assert.deepEqual([e.genre, e.parties.length], ['lecture', 1]);
});

test('an acknowledge goes to the write whose CRC it holds', () => {
  const [a, b] = [reglage(1), reglage(2)];
  const echanges = enEchanges([a, b, accuse(b), accuse(a)], { modules });
  assert.deepEqual(
    echanges.map((e) => [e.genre, ...e.parties.map((p) => p.octets)]),
    [
      ['ecriture', a.octets, accuse(a).octets],
      ['ecriture', b.octets, accuse(b).octets],
    ],
  );
});

test('an acknowledge of another module, or of nothing seen, is background', () => {
  const a = reglage(1);
  const echanges = enEchanges([a, accuse(a, BOUTON)]);
  assert.deepEqual(
    echanges.map((e) => [e.genre, e.parties.length]),
    [
      ['ecriture', 1],
      ['fond', 1],
    ],
  );
});

test('the shutdown frame of a power module is background, not sent by the board', () => {
  const [e] = enEchanges([arretAlimentation]);
  assert.equal(e.genre, 'fond');
  assert.equal(e.parties[0].sens, 'lecture');
});

test('the announces are background, and so is a report that nothing asked for', () => {
  const genres = enEchanges([annonce(3), reponse()]).map((e) => e.genre);
  assert.deepEqual(genres, ['fond', 'fond']);
});

test('a question asked again: two exchanges, the reply with the second', () => {
  const echanges = enEchanges([question(), question(), reponse()]);
  assert.deepEqual(
    echanges.map((e) => [e.genre, e.parties.length]),
    [
      ['lecture', 1],
      ['lecture', 2],
    ],
  );
});

test('a write sent again: two exchanges, the acknowledge with the second', () => {
  const a = reglage(1);
  const echanges = enEchanges([a, a, accuse(a)]);
  assert.deepEqual(
    echanges.map((e) => e.parties.length),
    [1, 2],
  );
});

test('a reply goes to the question of its module and of its register', () => {
  const autre = juste(LUMIERE, CMD, 1, 0x1103);
  const echanges = enEchanges([question(), question(BOUTON), autre, reponse(BOUTON), reponse()]);
  assert.deepEqual(
    echanges.map((e) => [e.parties[0].adresse, e.parties.length]),
    [
      [LUMIERE, 2],
      [BOUTON, 2],
      [LUMIERE, 1],
    ],
  );
});

test('a command waits for nothing, unless it asks for an acknowledge', () => {
  const donnes = [];
  const { trame } = creerAssembleur({ surEchange: (e) => donnes.push(e) });
  trame(juste(LUMIERE, CMD, 1, 0x80, [62, 255]));
  assert.deepEqual([donnes[0].genre, donnes[0].parties.length], ['commande', 1]);
  const programme = juste(LUMIERE, CMD | ACK, 1, 0x81, [1]);
  trame(programme);
  assert.equal(donnes.length, 1);
  trame(accuse(programme));
  assert.deepEqual([donnes[1].genre, donnes[1].parties.length], ['commande', 2]);
});

test('an event sent three times is one exchange', () => {
  const echanges = enEchanges([evenement(5), annonce(3), evenement(5), evenement(5)]);
  assert.deepEqual(
    echanges.map((e) => [e.genre, e.parties.length]),
    [
      ['evenement', 1],
      ['fond', 1],
    ],
  );
});

test('two events are two exchanges, even with a late repeat of the first', () => {
  const echanges = enEchanges([evenement(5), evenement(6), evenement(5), evenement(6)]);
  assert.equal(echanges.length, 2);
  // The counter goes from 127 back to 0.
  const tour = Array.from({ length: 129 }, (_, i) => evenement(i & 0x7f));
  assert.equal(enEchanges(tour).length, 129);
});

test('a module that restarts counts its events from the start again', () => {
  const echanges = enEchanges([evenement(1), annonce(15), annonce(1), evenement(1)]);
  assert.equal(echanges.filter((e) => e.genre === 'evenement').length, 2);
});

// A module may put several packets in a frame: the library reads each of them.
const APPUI = [1, 0x8101];
const RELACHEMENT = [1, 0x8202, [9, 0, 0, 0]];
const RAPPORT = [1, MESURE, [0xff, 0xff]];
const resumer = (echanges) => echanges.map((e) => [e.genre, e.parties.length, e.paquet ?? 0]);

test('a reply and an event in one frame: a whole reading and the event, whatever their order', () => {
  for (const [paquets, rang] of [
    [[APPUI, RAPPORT], 0],
    [[RAPPORT, APPUI], 1],
  ]) {
    const echanges = enEchanges([question(BOUTON), plusieurs(BOUTON, ...paquets)], { modules });
    assert.deepEqual(resumer(echanges), [
      ['lecture', 2, 0],
      ['evenement', 1, rang],
    ]);
    assert.equal(echanges[1].classe, 0x1473a263);
  }
});

test('an acknowledge and an event in one frame, whatever their order', () => {
  const ecriture = reglage(1, BOUTON);
  const accord = [0x3f, crcDe(ecriture)];
  for (const [paquets, rang] of [
    [[APPUI, accord], 0],
    [[accord, APPUI], 1],
  ]) {
    assert.deepEqual(resumer(enEchanges([ecriture, plusieurs(BOUTON, ...paquets)])), [
      ['ecriture', 2, 0],
      ['evenement', 1, rang],
    ]);
  }
});

test('the reply in the frame of a repeated event is not lost', () => {
  const trames = [plusieurs(BOUTON, APPUI), question(BOUTON), plusieurs(BOUTON, APPUI, RAPPORT)];
  assert.deepEqual(resumer(enEchanges(trames)), [
    ['evenement', 1, 0],
    ['lecture', 2, 0],
  ]);
});

test('each event of a frame is an exchange, its repeats left out', () => {
  const deux = plusieurs(BOUTON, APPUI, RELACHEMENT);
  assert.deepEqual(resumer(enEchanges([deux, deux, plusieurs(BOUTON, RELACHEMENT)])), [
    ['evenement', 1, 0],
    ['evenement', 1, 1],
  ]);
});

test('an announce and another packet in one frame', () => {
  const presence = [0, 0, [3, 3, 0, 0, 0x63, 0xa2, 0x73, 0x14]];
  assert.deepEqual(resumer(enEchanges([plusieurs(BOUTON, presence, APPUI)])), [
    ['fond', 1, 0],
    ['evenement', 1, 1],
  ]);
  assert.deepEqual(resumer(enEchanges([question(BOUTON), plusieurs(BOUTON, RAPPORT, presence)])), [
    ['lecture', 2, 0],
    ['fond', 1, 1],
  ]);
  // A restart that a second packet tells is seen too.
  const redemarre = [0, 0, [1, 3, 0, 0]];
  const trames = [annonce(9), evenement(1), plusieurs(BOUTON, RAPPORT, redemarre), evenement(1)];
  const genres = enEchanges(trames).map((e) => e.genre);
  assert.equal(genres.filter((genre) => genre === 'evenement').length, 2);
});

test('packets that answer nothing are one background frame', () => {
  const trame = plusieurs(BOUTON, APPUI, RAPPORT, [1, 0x1103, [0, 0, 0, 0]]);
  assert.deepEqual(resumer(enEchanges([trame])), [
    ['evenement', 1, 0],
    ['fond', 1, 1],
  ]);
});

test('one frame that answers two questions completes both', () => {
  const autre = juste(BOUTON, CMD, 1, 0x1103);
  const deux = plusieurs(BOUTON, RAPPORT, [1, 0x1103, [0, 0, 0, 0]]);
  assert.deepEqual(resumer(enEchanges([question(BOUTON), autre, deux])), [
    ['lecture', 2, 0],
    ['lecture', 2, 0],
  ]);
});

test('a wrong or cut frame names no module and joins no exchange', () => {
  const fausse = { ...reponse(), juste: false };
  const coupee = { ...fausse, coupe: true };
  const echanges = enEchanges([question(), fausse, coupee], { modules });
  assert.deepEqual(
    echanges.map((e) => [e.genre, e.classe, Boolean(e.douteux), e.coupe, e.parties[0].adresse]),
    [
      ['lecture', LUMIERE_CLASSE, false, false, LUMIERE],
      ['fond', null, true, false, null],
      ['fond', null, false, true, null],
    ],
  );
  assert.deepEqual(echanges[1].parties[0].octets, fausse.octets);
});

test('the class is that of the service, null when the module or its service is not known', () => {
  const classeDe = (index, table) =>
    enEchanges([juste(LUMIERE, CMD, index, MESURE)], { modules: table })[0].classe;
  assert.equal(classeDe(1, modules), LUMIERE_CLASSE);
  assert.equal(classeDe(2, modules), null);
  assert.equal(classeDe(1, {}), null);
  assert.equal(classeDe(0, {}), 0);
});

// The assembler, frame by frame.

test('the assembler gives a reading as soon as its reply is there', () => {
  const donnes = [];
  const { trame } = creerAssembleur({ surEchange: (e) => donnes.push(e) });
  trame(question());
  assert.equal(donnes.length, 0);
  trame(reponse());
  assert.equal(donnes.length, 1);
});

test('the assembler gives in the order of completion: a waiting question holds back nothing', () => {
  const donnes = [];
  const { trame, finir } = creerAssembleur({ surEchange: (e) => donnes.push(e) });
  [question(), annonce(1), question(BOUTON), reponse(BOUTON)].forEach(trame);
  assert.deepEqual(
    donnes.map((e) => e.genre),
    ['fond', 'lecture'],
  );
  finir();
  assert.deepEqual([donnes.length, donnes[2].parties[0].adresse], [3, LUMIERE]);
  finir();
  assert.equal(donnes.length, 3);
});

test('a question is given without its reply after four other requests of the board', () => {
  const donnes = [];
  const { trame } = creerAssembleur({ surEchange: (e) => donnes.push(e) });
  trame(question());
  for (let i = 0; i < 3; i++) [question(BOUTON), reponse(BOUTON)].forEach(trame);
  assert.equal(donnes.length, 3);
  trame(question(BOUTON));
  assert.deepEqual([donnes.length, donnes[3].parties[0].adresse], [4, LUMIERE]);
  // Too late: it answers nothing any more.
  trame(reponse());
  assert.equal(donnes[4].genre, 'fond');
});

test('enEchanges gives in the order of the first frames', () => {
  const echanges = enEchanges([question(), annonce(1), question(BOUTON), reponse(BOUTON)]);
  assert.deepEqual(
    echanges.map((e) => [e.genre, e.parties[0].adresse]),
    [
      ['lecture', LUMIERE],
      ['fond', BOUTON],
      ['lecture', BOUTON],
    ],
  );
});

test('the table of the modules is read at each frame', () => {
  const donnes = [];
  let table = {};
  const surEchange = (e) => donnes.push(e);
  const { trame } = creerAssembleur({ modules: () => table, surEchange });
  [question(), reponse()].forEach(trame);
  table = modules;
  [question(), reponse()].forEach(trame);
  assert.deepEqual(
    donnes.map((e) => e.classe),
    [null, LUMIERE_CLASSE],
  );
});

test('a simulated exchange has no time', () => {
  const datees = [question(), reponse()].map((t, i) => ({
    ...t,
    debut: i,
    fin: i + 1,
    reperes: t.octets.map(() => [i, i]),
  }));
  const [simule] = enEchanges(datees, { origine: 'simule' });
  assert.equal(simule.origine, 'simule');
  assert.deepEqual(
    ['debut', 'fin', 'delai'].filter((nom) => nom in simule),
    [],
  );
  assert.ok(simule.parties.every((p) => !('reperes' in p)));
  const [mesure] = enEchanges(datees);
  assert.deepEqual([mesure.origine, mesure.debut, mesure.fin], ['mesure', 0, 2]);
});
