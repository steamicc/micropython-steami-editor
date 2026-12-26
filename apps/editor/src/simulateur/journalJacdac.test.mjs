import assert from 'node:assert/strict';
import test from 'node:test';
import { FONDS_GARDES, creerJournalJacdac } from './journalJacdac.mjs';
import { ajouterLot } from './journalLots.mjs';
import { trame } from './puces/ligneJacdac.mjs';

const ID = [0xe0, 0x31, 0, 0, 0, 0, 0, 1];
const CLE = 'e031000000000001';
const LUMIERE = 0x17dc9a1c;
const CMD = 1;
const ACK = 2;
const LECTURE = 0x1101;

function banc(options) {
  const envois = [];
  const horloge = { t: 0 };
  let modules = { [CLE]: [LUMIERE] };
  const journal = creerJournalJacdac({
    envoyer: (lot) => envois.push(lot),
    horloge: () => horloge.t,
    modules: () => modules,
    ...options,
  });
  const envoyer = (flags, index, commande, charge = []) => {
    const octets = trame(ID, flags, [{ index, commande, charge }]);
    const depart = journal.depart();
    return () => {
      journal.trame(octets, { carte: true, depart });
      return octets;
    };
  };
  const b = {
    ...{ journal, envois, horloge },
    changerModules: (suite) => (modules = suite),
    envoyer,
    demander: (commande = LECTURE) => envoyer(CMD, 1, commande)(),
    repondre: (charge, commande = LECTURE, index = 1) =>
      journal.trame(trame(ID, 0, [{ index, commande, charge }]), { carte: false }),
    annoncer: (n = 1) =>
      journal.trame(trame(ID, 0, [{ index: 0, commande: 0, charge: [n, 3, 0, 0, 1, 2, 3, 4] }]), {
        carte: false,
      }),
    lire() {
      b.demander();
      b.repondre([0x0e, 0xed]);
    },
    // What the page keeps.
    page() {
      journal.expedier();
      const { FOND, ...lot } = envois.reduce(
        (g, { fond, ...suite }) => ({
          ...ajouterLot(g, suite, 500),
          FOND: fond ? ajouterLot(g.FOND, fond, FONDS_GARDES) : g.FOND,
        }),
        { liste: [], oublies: 0, FOND: { liste: [], oublies: 0 } },
      );
      return { ...lot, fond: FOND };
    },
    tout() {
      journal.vider();
      return b.page();
    },
  };
  return b;
}

const pendants = ({ liste }) => liste.map((e) => e.pendant?.ligne ?? null);

test('a question and its reply: one simulated exchange, without any time', () => {
  const b = banc();
  b.lire();
  const { liste, fond } = b.page();
  assert.equal(liste.length, 1);
  const [{ parties, ...e }] = liste;
  assert.deepEqual(e, {
    bus: 'JACDAC',
    origine: 'simule',
    coupe: false,
    classe: LUMIERE,
    genre: 'lecture',
  });
  assert.deepEqual(
    parties.map((p) => [p.sens, p.adresse, Array.isArray(p.octets), 'reperes' in p]),
    [
      ['ecriture', CLE, true, false],
      ['lecture', CLE, true, false],
    ],
  );
  assert.deepEqual(fond, { liste: [], oublies: 0 });
});

test('the modules are read when they are needed: one plugged while the program runs', () => {
  const b = banc();
  b.changerModules({});
  b.lire();
  b.changerModules({ [CLE]: [LUMIERE] });
  b.lire();
  assert.deepEqual(
    b.page().liste.map((e) => e.classe),
    [null, LUMIERE],
  );
});

test('the background is kept apart, the last ones, and pushes no exchange out', () => {
  const b = banc({ taille: 500 });
  b.lire();
  for (let i = 0; i < FONDS_GARDES + 30; i++) {
    b.horloge.t += 40;
    b.annoncer(15);
  }
  const { liste, oublies, fond } = b.page();
  assert.deepEqual([liste.length, oublies], [1, 0]);
  assert.deepEqual([fond.liste.length, fond.oublies], [FONDS_GARDES, 30]);
  assert.ok(fond.liste.every((e) => e.genre === 'fond'));
  assert.ok(b.envois.length > 5 && b.envois.length < 40, `${b.envois.length} batches`);
});

test('10 000 readings: the last 500, and how many are lost', () => {
  const b = banc();
  for (let i = 0; i < 10000; i++) b.lire();
  const { liste, oublies } = b.tout();
  assert.deepEqual([liste.length, oublies], [500, 9500]);
});

test('of the observed line: what it asks, not the events nor the background', () => {
  const b = banc();
  b.lire();
  b.journal.pendant({ ligne: 4, passage: 1 });
  b.annoncer();
  b.lire();
  b.repondre([], 0x8101);
  b.journal.sortir();
  b.lire();
  const page = b.page();
  assert.deepEqual(
    page.liste.map((e) => [e.genre, e.pendant?.ligne]),
    [
      ['lecture', undefined],
      ['lecture', 4],
      ['evenement', undefined],
      ['lecture', undefined],
    ],
  );
  assert.equal(page.fond.liste[0].pendant, undefined);
});

test('a line longer than the limit: the same, told at its end', () => {
  const b = banc();
  b.journal.pendant({ ligne: 4, passage: 1 });
  b.horloge.t = 600;
  b.lire();
  b.repondre([], 0x8101);
  b.lire();
  b.annoncer();
  assert.deepEqual(pendants(b.page()), [null, null, null]);
  b.journal.sortir();
  b.lire();
  assert.deepEqual(pendants(b.page()), [4, null, 4, null]);
});

test('a question of before the line that ends during it is not of the line', () => {
  const b = banc();
  b.demander(0x1182); // no reply
  b.journal.pendant({ ligne: 4, passage: 1 });
  b.horloge.t = 60;
  for (let i = 0; i < 5; i++) b.lire();
  b.journal.sortir();
  const { liste } = b.page();
  const perdue = liste.findIndex((e) => e.parties.length === 1);
  assert.ok(perdue >= 0 && perdue < 5);
  assert.deepEqual(
    pendants({ liste }),
    liste.map((_, i) => (i === perdue ? null : 4)),
  );
});

test('a frame that the line sent and that ends after it is of the line', () => {
  for (const attente of [0, 600]) {
    const b = banc();
    b.journal.pendant({ ligne: 4, passage: 1 });
    b.horloge.t = attente;
    const arrive = b.envoyer(CMD, 1, 0x80);
    b.journal.sortir();
    b.journal.pendant({ ligne: 5, passage: 1 });
    arrive();
    b.journal.sortir();
    assert.deepEqual(pendants(b.page()), [4], `${attente} ms`);
  }
});

test('a line left without its end gives nothing to the next one', () => {
  const b = banc();
  b.journal.pendant({ ligne: 4, passage: 1 });
  b.horloge.t = 100;
  b.demander(0x1182);
  b.lire();
  b.journal.pendant({ ligne: 5, passage: 1 });
  b.horloge.t = 200;
  b.lire();
  b.journal.sortir();
  const { liste } = b.tout();
  assert.deepEqual(
    liste.filter((e) => e.pendant).map((e) => [e.pendant.ligne, e.parties.length]),
    [[5, 2]],
  );
});

test('a question without a reply is given after a while, not kept until the end', () => {
  const b = banc();
  b.demander();
  b.journal.relancer();
  assert.deepEqual(b.page().liste, []);
  const attente = b.journal.avantAttente();
  assert.ok(attente > 0 && attente < 500, `${attente}`);
  b.horloge.t = attente;
  b.journal.relancer();
  const { liste } = b.page();
  assert.deepEqual(
    liste.map((e) => [e.genre, e.parties.length]),
    [['lecture', 1]],
  );
  assert.equal(b.journal.avantAttente(), Infinity);
});

test('a write and its acknowledge; what has no reply leaves at the end', () => {
  const b = banc();
  const octets = b.envoyer(CMD | ACK, 1, 0x2001, [1])();
  b.repondre([], octets[0] | (octets[1] << 8), 0x3f);
  b.demander();
  const { liste } = b.tout();
  assert.deepEqual(
    liste.map((e) => [e.genre, e.parties.length]),
    [
      ['ecriture', 2],
      ['lecture', 1],
    ],
  );
});

test('the announce of the board itself is background', () => {
  const b = banc();
  b.journal.pendant({ ligne: 1, passage: 1 });
  b.envoyer(0, 0, 0, [1, 15, 1, 0])();
  b.journal.sortir();
  const { liste, fond } = b.tout();
  assert.deepEqual([liste.length, fond.liste.length], [0, 1]);
  assert.equal(fond.liste[0].pendant, undefined);
});
