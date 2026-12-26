import assert from 'node:assert/strict';
import test from 'node:test';
import { crc16, creerLigne, trame } from './ligneJacdac.mjs';

const CMD = 0x01;
const ACK = 0x02;
const SERVO = 0x12fc9103;

const lireU16 = (o) => o[0] | (o[1] << 8);

// The frames of what the board read: { flags, id, crc, paquets: [{ index, commande, charge }] }.
function decoder(octets) {
  const trames = [];
  let i = 0;
  while (i < octets.length) {
    const fin = i + 12 + octets[i + 2];
    assert.equal(lireU16(octets.slice(i)), crc16(octets, i + 2, fin), 'crc');
    const paquets = [];
    for (let p = i + 12; p + 4 <= fin; p += (4 + octets[p] + 3) & ~3) {
      paquets.push({
        index: octets[p + 1],
        commande: lireU16(octets.slice(p + 2)),
        charge: [...octets.slice(p + 4, p + 4 + octets[p])],
      });
    }
    trames.push({
      flags: octets[i + 3],
      id: [...octets.slice(i + 4, i + 12)],
      crc: lireU16(octets.slice(i)),
      paquets,
    });
    i = fin;
  }
  return trames;
}

const ID = [1, 2, 3, 4, 5, 6, 7, 8];

// A module of two servos, the first one with its angle (0x02, writable) and a const register.
const servos = (surcharge = {}) => ({
  cle: 'bras',
  id: ID,
  produit: 0x1234,
  branche: true,
  services: [
    {
      classe: SERVO,
      registres: [
        [0x02, Uint8Array.of(0, 0, 90, 0), true],
        [0x181, Uint8Array.of(7, 0), false],
      ],
    },
    { classe: SERVO, registres: [[0x02, Uint8Array.of(0, 0, 90, 0), true]] },
  ],
  ...surcharge,
});

// A line with `modules` posed, on an open UART; aller(ms) moves the clock.
function ligne(modules = [servos()]) {
  let t = 0;
  const dit = { ecritures: [], commandes: [], identifies: [], trames: [] };
  let departs = 0;
  const l = creerLigne({
    maintenant: () => t,
    surEcriture: (...args) =>
      dit.ecritures.push(args.map((a) => (a instanceof Uint8Array ? [...a] : a))),
    surCommande: (...args) =>
      dit.commandes.push(args.map((a) => (a instanceof Uint8Array ? [...a] : a))),
    identifier: (cle) => dit.identifies.push(cle),
    surDepart: () => ++departs,
    surTrame: (octets, de) => dit.trames.push({ ...decoder(octets)[0], ...de }),
  });
  for (const m of modules) l.poser(m);
  l.ouvrir(1000000, 1 << 16);
  const lire = () => decoder(l.lire(1 << 20));
  return {
    l,
    dit,
    lire,
    aller: (ms) => (t = ms),
    // The frames that are not the board's own echo.
    reponses: () => lire().filter((f) => !(f.flags & CMD)),
    envoyer(index, commande, charge = [], flags = CMD) {
      l.ecrire(trame(ID, flags, [{ index, commande, charge }]));
    },
  };
}

test('a module of data announces its services and answers its registers', () => {
  const b = ligne();
  b.aller(600);
  const [annonce] = b.reponses();
  assert.deepEqual(annonce.id, ID);
  assert.deepEqual(annonce.paquets, [
    { index: 0, commande: 0, charge: [0x11, 0x03, 0, 0, 3, 0x91, 0xfc, 0x12, 3, 0x91, 0xfc, 0x12] },
  ]);
  b.envoyer(2, 0x1000 | 0x02);
  b.aller(700);
  const [reponse] = b.reponses().filter((f) => f.paquets[0].index === 2);
  assert.deepEqual(reponse.paquets, [{ index: 2, commande: 0x1002, charge: [0, 0, 90, 0] }]);
  b.envoyer(1, 0x1000 | 0x181);
  b.aller(800);
  assert.deepEqual(
    b.reponses().filter((f) => f.paquets[0].index === 1)[0].paquets[0].charge,
    [7, 0],
  );
});

test('a set on a register that can be written changes it, tells it and gets an ACK', () => {
  const b = ligne();
  b.aller(600);
  b.lire();
  b.envoyer(1, 0x2000 | 0x02, [0, 0, 45, 0], CMD | ACK);
  b.aller(700);
  const trames = b.lire();
  const echo = trames.find((f) => f.flags & CMD);
  const [accuse] = trames.filter((f) => !(f.flags & CMD));
  assert.equal(accuse.paquets[0].index, 0x3f);
  assert.equal(accuse.paquets[0].commande, echo.crc);
  assert.deepEqual(b.dit.ecritures, [['bras', 0, 0x02, [0, 0, 45, 0]]]);
  b.envoyer(1, 0x1000 | 0x02);
  b.aller(800);
  assert.deepEqual(b.reponses()[0].paquets[0].charge, [0, 0, 45, 0]);
});

test('a set on a const register changes nothing, and still gets its ACK', () => {
  const b = ligne();
  b.aller(600);
  b.lire();
  b.envoyer(1, 0x2000 | 0x181, [9, 9], CMD | ACK);
  b.aller(700);
  const trames = b.lire();
  const echo = trames.find((f) => f.flags & CMD);
  assert.equal(trames.find((f) => !(f.flags & CMD)).paquets[0].commande, echo.crc);
  assert.deepEqual(b.dit.ecritures, []);
  b.envoyer(1, 0x1000 | 0x181);
  b.aller(800);
  assert.deepEqual(b.reponses()[0].paquets[0].charge, [7, 0]);
});

test('an unknown register gets no answer', () => {
  const b = ligne();
  b.aller(600);
  b.lire();
  b.envoyer(1, 0x1000 | 0x555);
  b.envoyer(5, 0x1000 | 0x02);
  b.aller(700);
  assert.deepEqual(b.reponses(), []);
});

test('a command is told with its bytes', () => {
  const b = ligne();
  b.envoyer(2, 0x80, [1, 2, 3]);
  assert.deepEqual(b.dit.commandes, [['bras', 1, 0x80, [1, 2, 3]]]);
});

test('identify is told, the product id is answered, a module of product null stays silent', () => {
  const b = ligne([servos(), servos({ cle: 'muet', id: [9, 9, 9, 9, 9, 9, 9, 9], produit: null })]);
  b.aller(600);
  b.lire();
  b.envoyer(0, 0x1000 | 0x181);
  b.l.ecrire(
    trame([9, 9, 9, 9, 9, 9, 9, 9], CMD, [{ index: 0, commande: 0x1000 | 0x181, charge: [] }]),
  );
  b.l.ecrire(trame([9, 9, 9, 9, 9, 9, 9, 9], CMD, [{ index: 0, commande: 0x81, charge: [] }]));
  b.aller(700);
  assert.deepEqual(
    b.reponses().map((f) => [f.id[0], f.paquets[0].charge]),
    [[1, [0x34, 0x12, 0, 0]]],
  );
  assert.deepEqual(b.dit.identifies, ['muet']);
});

test('an event is sent three times, 20 ms apart, and its counter goes from 1 to 127, then 1', () => {
  const b = ligne();
  const evenements = () => b.reponses().filter((f) => f.paquets[0].commande & 0x8000);
  b.l.evenement('bras', 1, 0x05, [7], 100);
  const vus = [];
  for (const ms of [100, 101, 119, 121, 139, 141, 400]) {
    b.aller(ms);
    vus.push(evenements().length);
  }
  assert.deepEqual(vus, [0, 1, 0, 1, 0, 1, 0]);
  b.aller(500);
  for (let n = 2; n <= 128; n++) b.l.evenement('bras', 1, 0x05, [], 500);
  b.aller(600);
  const compteurs = evenements().map((f) => (f.paquets[0].commande >> 8) & 0x7f);
  // Copies of events sent together interleave: the first copies come first, in order.
  assert.deepEqual(compteurs.slice(0, 127), [...Array(126).keys()].map((n) => n + 2).concat(1));
  const parCompteur = Object.groupBy(compteurs, (c) => c);
  assert.equal(Object.keys(parCompteur).length, 127);
  assert.ok(Object.values(parCompteur).every((copies) => copies.length === 3));
});

test('unplugged: no frame; plugged again: its announces start again at 1', () => {
  const b = ligne();
  b.aller(5000);
  const avant = b.reponses();
  assert.equal(avant.at(-1).paquets[0].charge[0], 0x1a);
  b.l.brancher('bras', false);
  b.envoyer(1, 0x1000 | 0x02);
  b.aller(8000);
  assert.deepEqual(b.reponses(), []);
  b.l.brancher('bras', true);
  b.aller(8700);
  assert.equal(b.reponses()[0].paquets[0].charge[0], 0x11);
});

// An event sent at 1000 has copies at 1000, 1020 and 1040: at 1025 two have arrived, one is on
// its way. Unplugging or removing keeps what arrived and drops what is on its way.
function avecEvenement(agir) {
  const b = ligne();
  b.aller(1000);
  b.l.evenement('bras', 1, 0x05, [], 1000);
  b.aller(1025);
  agir(b);
  b.aller(1100);
  return b.reponses().filter((f) => f.paquets[0].commande & 0x8000).length;
}

test('unplugged: the frames that arrived stay, those on their way are lost', () => {
  assert.equal(
    avecEvenement((b) => b.l.brancher('bras', false)),
    2,
  );
});

test('retirer forgets a module: the frames that arrived stay, those on their way are lost', () => {
  assert.equal(
    avecEvenement((b) => b.l.retirer('bras')),
    2,
  );
});

test('the first announce comes after premiereAnnonce ms, 37 by default', () => {
  const premiere = (module) => {
    const b = ligne([module]);
    for (let ms = 0; ms < 1000; ms++) {
      b.aller(ms);
      if (b.reponses().length) return ms;
    }
    return null;
  };
  // The frame takes a fraction of a millisecond on the line.
  assert.equal(premiere(servos()), 38);
  assert.equal(premiere(servos({ premiereAnnonce: 100 })), 101);
});

test('an event of an unknown service, or of a code outside 0-255, sends nothing', () => {
  const b = ligne();
  for (const [service, code] of [
    [2, 5],
    [-1, 5],
    [0.5, 5],
    [0, -1],
    [0, 256],
    [0, 1.5],
  ]) {
    b.l.evenement('bras', service, code, [], 100);
  }
  b.aller(1000);
  assert.deepEqual(
    b.reponses().filter((f) => f.paquets[0].commande & 0x8000),
    [],
  );
});

test('what is told of a set or of a command is a copy: changing it changes no register', () => {
  const copies = [];
  let t = 0;
  const l = creerLigne({
    maintenant: () => t,
    surEcriture: (cle, service, numero, octets) => {
      assert.ok(octets instanceof Uint8Array);
      copies.push(octets);
      octets.fill(0xee);
    },
    surCommande: (cle, service, commande, octets) => {
      assert.ok(octets instanceof Uint8Array);
      octets.fill(0xee);
    },
    identifier: () => {},
  });
  l.poser(servos());
  l.ouvrir(1000000, 4096);
  l.ecrire(trame(ID, CMD, [{ index: 1, commande: 0x2002, charge: [1, 2, 3, 4] }]));
  l.ecrire(trame(ID, CMD, [{ index: 1, commande: 0x80, charge: [1, 2] }]));
  l.ecrire(trame(ID, CMD, [{ index: 1, commande: 0x1002, charge: [] }]));
  t = 100;
  const lu = decoder(l.lire(1 << 20)).filter((f) => !(f.flags & CMD));
  const reponse = lu.find((f) => f.paquets[0].commande === 0x1002);
  assert.deepEqual(reponse.paquets[0].charge, [1, 2, 3, 4]);
});

test('a behaviour that throws does not leave the line stuck in its step', () => {
  let t = 0;
  let casse = false;
  const l = creerLigne({
    maintenant: () => t,
    surEcriture: () => {},
    surCommande: () => {},
    identifier: () => {},
  });
  l.poser(servos({ branche: false }), {
    avant: () => {
      if (casse) throw new Error('boom');
    },
  });
  l.ouvrir(1000000, 4096);
  casse = true;
  assert.throws(() => l.avancer(500), /boom/);
  casse = false;
  t = 2000;
  // Out of a step, a plug is at the time of the clock (2000), not at that of the failed step.
  l.brancher('bras', true);
  t = 2040;
  assert.equal(decoder(l.lire(1 << 20)).length, 1);
});

test('changer sets a register without telling it, and the behaviour can reshape a write', () => {
  let t = 0;
  const vus = [];
  const l = creerLigne({
    maintenant: () => t,
    surEcriture: (...args) => vus.push(args),
    surCommande: () => {},
    identifier: () => {},
  });
  l.poser(servos(), {
    ecriture: (service, numero, octets) => (octets.length === 2 ? octets : null),
  });
  l.ouvrir(1000000, 4096);
  l.changer('bras', 0, 0x02, [1, 2, 3, 4]);
  l.ecrire(trame(ID, CMD, [{ index: 1, commande: 0x1002, charge: [] }]));
  l.ecrire(trame(ID, CMD, [{ index: 1, commande: 0x2002, charge: [5] }]));
  t = 700;
  const lus = decoder(l.lire(1 << 20)).filter((f) => !(f.flags & CMD) && f.paquets[0].index === 1);
  assert.deepEqual(lus[0].paquets[0].charge, [1, 2, 3, 4]);
  assert.deepEqual(vus, []);
  l.ecrire(trame(ID, CMD, [{ index: 1, commande: 0x2002, charge: [8, 9] }]));
  assert.deepEqual(
    vus.map((v) => [v[0], v[1], v[2], [...v[3]]]),
    [['bras', 0, 2, [8, 9]]],
  );
});

test('avant and apres run around the announces of a plugged module', () => {
  const appels = [];
  let t = 0;
  const l = creerLigne({
    maintenant: () => t,
    surEcriture: () => {},
    surCommande: () => {},
    identifier: () => {},
  });
  l.poser(servos({ branche: false }), {
    avant: (ms) => appels.push(['avant', ms]),
    apres: (ms) => appels.push(['apres', ms]),
  });
  l.avancer(100);
  l.brancher('bras', true);
  l.avancer(200);
  assert.deepEqual(appels, [
    ['avant', 100],
    ['avant', 200],
    ['apres', 200],
  ]);
});

const dites = (b) => b.dit.trames.map((f) => [f.carte, f.paquets[0].index, f.paquets[0].commande]);

test('each frame of the board and of the modules is told once it is on the line, in its order', () => {
  const b = ligne();
  b.aller(600);
  b.l.avancer(600);
  assert.deepEqual(dites(b).splice(0), [
    [false, 0, 0],
    [false, 0, 0],
  ]);
  b.dit.trames.length = 0;
  b.envoyer(1, 0x1000 | 0x02);
  assert.deepEqual(dites(b), [], 'not on the line yet');
  b.aller(600.5);
  b.l.avancer(600.5);
  assert.deepEqual(dites(b), [[true, 1, 0x1002]]);
  assert.equal(b.dit.trames[0].depart, 1);
  b.aller(700);
  b.lire();
  b.l.avancer(700);
  assert.deepEqual(dites(b), [
    [true, 1, 0x1002],
    [false, 1, 0x1002],
  ]);
  assert.equal(b.dit.trames[1].depart, undefined);
});

test('several frames in one write: each one is told, bytes of none are not', () => {
  const b = ligne([]);
  const une = trame(ID, CMD, [{ index: 1, commande: 0x1101, charge: [] }]);
  const deux = trame(ID, 0, [{ index: 0, commande: 0, charge: [1, 0, 0, 0] }]);
  b.l.ecrire(Uint8Array.of(...une, 1, 2, ...deux));
  b.l.ecrire(Uint8Array.of(83, 84));
  b.aller(10);
  b.lire = () => b.l.lire(1 << 20);
  b.lire();
  assert.deepEqual(dites(b), [
    [true, 1, 0x1101],
    [true, 0, 0],
  ]);
  assert.deepEqual(
    b.dit.trames.map((f) => f.depart),
    [1, 2],
  );
});

test('the frames are told when the receive buffer is full, and once the UART is closed', () => {
  const b = ligne();
  b.l.ouvrir(1000000, 4);
  b.aller(600);
  b.l.avancer(600);
  assert.equal(b.l.disponibles(), 4);
  assert.equal(b.dit.trames.length, 2);
  b.envoyer(1, 0x1000 | 0x02);
  b.l.fermer();
  b.aller(700);
  b.l.avancer(700);
  assert.deepEqual(dites(b).slice(2), [
    [true, 1, 0x1002],
    [false, 1, 0x1002],
  ]);
});

test('terminer() tells the frames that are still on their way, once', () => {
  const b = ligne();
  b.aller(600);
  b.l.avancer(600);
  b.dit.trames.length = 0;
  b.envoyer(1, 0x1000 | 0x02);
  b.l.terminer();
  const attendues = [
    [true, 1, 0x1002],
    [false, 1, 0x1002],
  ];
  assert.deepEqual(dites(b), attendues);
  assert.deepEqual(b.lire().length, 2, 'the program has not received them earlier');
  b.aller(700);
  assert.equal(b.lire().length, 2, 'it still receives them');
  assert.deepEqual(dites(b), attendues);
});

test('the table of the modules: the classes of the services by identifier, as they are now', () => {
  const b = ligne();
  assert.deepEqual(b.l.modules(), { '0102030405060708': [SERVO, SERVO] });
  b.l.poser(servos({ cle: 'autre', id: [9, 2, 3, 4, 5, 6, 7, 8], branche: false }));
  assert.deepEqual(Object.keys(b.l.modules()), ['0102030405060708', '0902030405060708']);
});

test('the table of the modules keeps one that is taken away, as it was last', () => {
  const b = ligne();
  b.l.retirer('bras');
  assert.deepEqual(b.l.modules(), { '0102030405060708': [SERVO, SERVO] });
  const { services } = servos();
  b.l.poser(servos({ services: services.slice(1) }));
  assert.deepEqual(b.l.modules(), { '0102030405060708': [SERVO] });
});
