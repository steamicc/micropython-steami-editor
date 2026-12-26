// The modules of the page, with the shared memory for real; the test plays the engine.
import assert from 'node:assert/strict';
import test from 'node:test';
import { coteMoteur, creerMemoire } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { EMPLACEMENTS, appareilExterne, creerLigneJacdac } from './puces/jacdac.mjs';

const SERVO = 0x12fc9103;
const ANGLE = 0x02;
const ACTIF = 0x01;

const servo = (angle = 90) => ({
  classe: SERVO,
  registres: [
    [ANGLE, [0, 0, angle, 0], true],
    [ACTIF, [0], true],
    [0x181, [7, 0], false],
  ],
});

// appels: what the module of `poser` was told. moteur: the other side of the memory.
function banc() {
  const memoire = creerMemoire();
  const appels = [];
  const changements = [];
  const externes = creerModulesExternes({
    memoire,
    surChangement: () => changements.push(externes.liste),
  });
  const moteur = coteMoteur(memoire.tampon);
  const b = {
    ...{ memoire, externes, appels, changements, moteur },
    poser: (plus = {}) =>
      externes.poser(
        { nom: 'Servo', produit: 918447378, services: [servo(), servo()], ...plus },
        {
          surEcriture: (...recu) => appels.push(['ecriture', ...recu]),
          surCommande: (...recu) => appels.push(['commande', ...recu]),
          surBranchement: (oui) => appels.push(['branchement', oui]),
        },
      ),
    // The engine reads what is there, and says so.
    lire() {
      const lots = moteur.lotsModules();
      lots.forEach(() => externes.recevoir({ type: 'place', quoi: 'modules' }));
      return lots;
    },
    dire: (cle, code, octets, duProgramme = true, plus = {}) =>
      externes.recevoir({
        ...{ type: 'jacdac', genre: 'registre', cle, service: 0, code, duProgramme },
        ...{ octets: Uint8Array.from(octets), ...plus },
      }),
    registre(code, service = 0, module = externes.etat()[0]) {
      const [, octets] = module.services[service].registres.find(([numero]) => numero === code);
      return [...octets];
    },
  };
  return b;
}

test('the state given to an engine holds what the program wrote before', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.dire(cle, ANGLE, [0, 0, 12, 0]);
  // As the bytes come: shorter than the register, or longer.
  b.dire(cle, ACTIF, [1, 2, 3]);
  b.externes.enMarche(false);
  const [module] = b.externes.etat();
  assert.equal(module.cle, cle);
  assert.equal(module.produit, 918447378);
  assert.equal(module.branche, true);
  assert.deepEqual(
    module.services.map((s) => s.classe),
    [SERVO, SERVO],
  );
  assert.deepEqual(b.registre(ANGLE), [0, 0, 12, 0]);
  assert.deepEqual(b.registre(ACTIF), [1, 2, 3]);
  assert.deepEqual(b.registre(ANGLE, 1), [0, 0, 90, 0]);
  assert.deepEqual(
    module.services[0].registres.map(([, , ecriture]) => ecriture),
    [true, true, false],
  );
});

test('a module without a product does not answer for one', () => {
  const b = banc();
  b.externes.poser({ nom: 'Servo', services: [servo()] });
  assert.equal(b.externes.etat()[0].produit, null);
});

test('without a program, a change goes to the copy and nothing is sent', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.changer(cle, 0, ANGLE, [0, 0, 30, 0]);
  b.externes.evenement(cle, 0, 1, []);
  b.externes.brancher(cle, false);
  b.externes.brancher(cle, true);
  b.externes.changer(cle, 1, ANGLE, [0, 0, 40, 0]);
  assert.deepEqual(b.moteur.lotsModules(), []);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 90, 0]);
  assert.deepEqual(b.registre(ANGLE, 1), [0, 0, 40, 0]);
});

test('while a program computes, a hundred changes make one batch with the last value', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ACTIF, [1]);
  for (let i = 1; i <= 100; i++) b.externes.changer(cle, 0, ANGLE, [0, 0, i, 0]);
  assert.deepEqual(
    b.lire().map((lot) => lot.map((op) => [op.genre, op.code, op.octets])),
    [[['registre', ACTIF, [1]]]],
  );
  assert.deepEqual(b.lire(), [
    [{ genre: 'registre', cle, service: 0, code: ANGLE, octets: [0, 0, 100, 0] }],
  ]);
  assert.deepEqual(b.lire(), []);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 100, 0]);
});

test('a change made just after the start reaches the program; one that it never read stays in the copy', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 1, 0]);
  b.moteur.demarrer();
  assert.deepEqual(b.lire()[0][0].octets, [0, 0, 1, 0]);

  // One batch on its way, another one that waits: neither is read.
  b.externes.changer(cle, 0, ANGLE, [0, 0, 2, 0]);
  b.externes.changer(cle, 0, ACTIF, [1]);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 3, 0]);
  b.dire(cle, ANGLE, [0, 0, 77, 0]);
  b.externes.enMarche(false);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 3, 0]);
  assert.deepEqual(b.registre(ACTIF), [1]);
  // Nor does the engine, which stays for the console, find it later over a newer value.
  b.externes.changer(cle, 0, ANGLE, [0, 0, 4, 0]);
  b.externes.enMarche(true);
  assert.deepEqual(b.moteur.lotsModules(), []);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 4, 0]);
});

test('a batch that was read is in the copy, even when the engine is lost just after', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 5, 0]);
  b.lire();
  b.dire(cle, ANGLE, [0, 0, 6, 0]);
  b.externes.enMarche(false);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 6, 0], 'the program wrote after the batch');
});

test('a batch larger than the queue goes through whole', () => {
  const b = banc();
  const registres = Array.from({ length: 40 }, (_, i) => [i + 1, new Array(236).fill(200), true]);
  b.externes.enMarche(true);
  const cle = b.poser({
    services: Array.from({ length: 8 }, () => ({ classe: SERVO, registres })),
  });
  let lots = [];
  for (let i = 0; i < 100 && lots.length === 0; i++) {
    lots = b.moteur.lotsModules();
    if (b.moteur.placeAttendue()) b.memoire.deposerTout();
  }
  const [[{ genre, module }]] = lots;
  assert.equal(genre, 'poser');
  assert.equal(module.cle, cle);
  assert.equal(module.services.length, 8);
  assert.deepEqual(module.services[7].registres[39], [40, new Array(236).fill(200), true]);
});

test('a batch read in part when its program ends does not mix with the next one', () => {
  const b = banc();
  const registres = Array.from({ length: 40 }, (_, i) => [i + 1, new Array(236).fill(200), true]);
  b.externes.enMarche(true);
  const cle = b.poser({
    services: Array.from({ length: 8 }, () => ({ classe: SERVO, registres })),
  });
  assert.deepEqual(b.moteur.lotsModules(), []);
  b.externes.enMarche(false);
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, 1, [9]);
  assert.deepEqual(b.lire(), [[{ genre: 'registre', cle, service: 0, code: 1, octets: [9] }]]);
});

test('all that is asked for at a stop of the step by step goes in one batch', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ACTIF, [1]);
  b.externes.evenement(cle, 0, 1, []);
  b.externes.changer(cle, 0, ACTIF, [0]);
  b.externes.evenement(cle, 0, 2, []);
  b.externes.regrouper();
  const [lot, ...autres] = b.lire();
  assert.deepEqual(
    lot.map((op) => [op.genre, op.code, ...op.octets]),
    [
      ['registre', ACTIF, 1],
      ['evenement', 1],
      ['registre', ACTIF, 0],
      ['evenement', 2],
    ],
  );
  assert.deepEqual(autres, []);
  // Read once: the next one goes at once.
  b.externes.regrouper();
  b.externes.changer(cle, 0, ACTIF, [1]);
  b.externes.regrouper();
  assert.equal(b.lire().length, 1);
});

test('the 64 last events are kept, in their order', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ACTIF, [1]);
  for (let i = 0; i < 100; i++) b.externes.evenement(cle, 1, i, [i]);
  b.lire();
  const [lot] = b.lire();
  assert.deepEqual(
    lot.map((op) => [op.genre, op.service, op.code, ...op.octets]),
    Array.from({ length: 64 }, (_, i) => ['evenement', 1, 36 + i, 36 + i]),
  );
});

test('too many events: the first of those that come most often is lost', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ACTIF, [1]);
  // A press, then a button held for a long time.
  for (const code of [1, 2, 1]) b.externes.evenement(cle, 1, code, []);
  for (let i = 0; i < 100; i++) b.externes.evenement(cle, 1, 0x81, [i]);
  b.externes.evenement(cle, 1, 2, []);
  b.lire();
  const [lot] = b.lire();
  assert.deepEqual(
    lot.map((op) => [op.code, ...op.octets]),
    [[1], [2], [1], ...Array.from({ length: 60 }, (_, i) => [0x81, 40 + i]), [2]],
  );
});

test('sixteen ids, sorted after those of kit A; the seventeenth is refused; a freed one is taken again', () => {
  const b = banc();
  const cles = Array.from({ length: 14 }, () => b.poser());
  const double = b.poser({ appareils: 2 });
  const idsDe = (cle) => {
    const { appareils } = b.externes.etat().find((m) => m.cle === cle);
    return appareils.map(({ id }) => id);
  };
  const ids = b.externes.etat().flatMap(({ cle }) => idsDe(cle));
  assert.deepEqual(
    ids.map(([premier]) => premier),
    Array.from({ length: 16 }, (_, i) => 226 + i),
  );
  assert.equal(new Set(ids.map((id) => id.slice(1).join())).size, 16);
  for (const id of ids) {
    assert.equal(id.length, 8);
    assert.ok(id.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255));
  }
  assert.throws(() => b.poser(), /^Error: plein$/);
  assert.equal(b.externes.liste.length, 15);
  b.externes.retirer(cles[3]);
  assert.throws(() => b.poser({ appareils: 2 }), /^Error: plein$/);
  const rendu = b.poser();
  assert.deepEqual(idsDe(rendu), [ids[3]]);
  assert.notEqual(rendu, cles[3]);
  assert.deepEqual(idsDe(double), ids.slice(14));
});

// The rank of the ids of a module of the page.
const rangsDe = (b, cle) =>
  b.externes
    .etat()
    .find((m) => m.cle === cle)
    .appareils.map(({ id }) => id[0] - 226);

test('places reserved: the order of the numbers, whoever starts first', () => {
  const b = banc();
  const un = b.externes.reserver();
  const deux = b.externes.reserver(un);
  assert.deepEqual([un, deux], [0, 1]);
  const second = b.poser({ rang: deux });
  const autre = b.poser();
  const premier = b.poser({ rang: un });
  assert.deepEqual(
    [premier, second, autre].map((cle) => rangsDe(b, cle)),
    [[0], [1], [2]],
  );
  // Taken by another module of the same device: as without a place.
  assert.deepEqual(rangsDe(b, b.poser({ rang: un })), [3]);
  // Its place waits for it.
  b.externes.retirer(premier);
  assert.deepEqual(rangsDe(b, b.poser()), [4]);
  assert.deepEqual(rangsDe(b, b.poser({ rang: un, appareils: 2 })), [0, 5]);
});

test('a place freed below is not taken by the second one', () => {
  const { externes } = banc();
  const [un, deux] = [externes.reserver(), externes.reserver()];
  externes.liberer(un);
  assert.equal(externes.reserver(deux), 2, 'above');
  for (let rang = 3; rang < 16; rang++) assert.equal(externes.reserver(deux), rang);
  assert.equal(externes.reserver(deux), 0, 'the lowest one, when there is none above');
  assert.equal(externes.reserver(), null);
  externes.liberer(null);
  assert.equal(externes.reserver(), null);
});

test('a place where a module is cannot be reserved', () => {
  const b = banc();
  b.poser();
  assert.equal(b.externes.reserver(), 1);
});

test('without a place reserved: the others are skipped, and count', () => {
  const b = banc();
  const rangs = Array.from({ length: 15 }, () => b.externes.reserver());
  assert.deepEqual(rangsDe(b, b.poser()), [15]);
  assert.throws(() => b.poser(), /^Error: plein$/);
  b.externes.liberer(rangs[4]);
  assert.deepEqual(rangsDe(b, b.poser()), [4]);
});

test('a module of kit A has its own id, and takes none of the sixteen places', () => {
  const idDuMoteur = (cle) => {
    // As the engine announces it.
    let t = 0;
    const ligne = creerLigneJacdac({
      ...{ modules: [cle], lire: () => ({ branche: true, valeur: 0 }) },
      ...{ anneau() {}, identifier() {}, maintenant: () => t },
    });
    ligne.ouvrir(1_000_000, 4096);
    t = 1000;
    return [...ligne.lire(4096).slice(4, 12)];
  };
  const slider = { nom: 'Slider', services: [servo()], emplacement: 'Slider1' };
  const etatDe = (b, cle) => b.externes.etat().find((m) => m.cle === cle);
  for (const avant of [0, 16]) {
    const b = banc();
    const poserSeize = () => Array.from({ length: 16 }, () => b.poser());
    if (avant) poserSeize();
    assert.equal(b.externes.poser(slider), 'Slider1', 'its key is its place');
    if (!avant) poserSeize();
    assert.deepEqual(
      etatDe(b, 'Slider1').appareils.map(({ id }) => id),
      [idDuMoteur('Slider1')],
    );
    assert.equal(b.externes.liste.length, 17);
    assert.throws(() => b.poser(), /^Error: plein$/);
    assert.throws(() => b.externes.poser(slider), /Slider1 is taken/);
    b.externes.poser({ ...slider, emplacement: 'Slider2' });
    assert.deepEqual(etatDe(b, 'Slider2').appareils[0].id, idDuMoteur('Slider2'));
  }
  const b = banc();
  assert.throws(() => b.externes.poser({ ...slider, emplacement: 'Slider3' }), /unknown module/);
  assert.throws(() => b.externes.poser({ ...slider, appareils: 2 }), /2 devices/);
  assert.deepEqual(b.externes.liste, []);
});

test('the first announces of the modules of the page are spread, as those of kit A', () => {
  const debuts = Array.from({ length: 16 }, (_, rang) => appareilExterne(rang).premiereAnnonce);
  assert.equal(new Set(debuts).size, 16);
  assert.ok(debuts.every((ms) => ms >= 37 && ms < 518));
  // Its first byte is over the last one of kit A.
  let plusGrand = 0;
  const ligne = creerLigneJacdac({
    modules: EMPLACEMENTS.map(({ cle }) => cle),
    lire: () => ({ branche: true, valeur: 0 }),
    ...{ anneau() {}, identifier() {}, maintenant: () => (plusGrand ? 5000 : 0) },
  });
  ligne.ouvrir(1_000_000, 4096);
  plusGrand = 1;
  const recus = ligne.lire(4096);
  for (let i = 0; i < recus.length; i += 12 + recus[i + 2]) {
    plusGrand = Math.max(plusGrand, recus[i + 4]);
  }
  assert.ok(plusGrand > 200 && plusGrand < appareilExterne(0).id[0], `${plusGrand}`);
});

test('surEcriture is called for the program, not for its own changes', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 5, 0]);
  b.lire();
  b.dire(cle, ANGLE, [0, 0, 5, 0], false);
  assert.deepEqual(b.appels, []);
  b.dire(cle, ANGLE, [0, 0, 8, 0]);
  b.dire(cle, 0x80, [1], true, { genre: 'commande', service: 1 });
  assert.deepEqual(b.appels, [
    ['ecriture', 0, ANGLE, Uint8Array.of(0, 0, 8, 0)],
    ['commande', 1, 0x80, Uint8Array.of(1)],
  ]);
  // What is said of a module taken away meanwhile.
  b.externes.retirer(cle);
  b.dire(cle, ANGLE, [0, 0, 9, 0]);
  assert.equal(b.appels.length, 2);
});

test('lire: what the program will read, asked for or not yet', () => {
  const b = banc();
  const cle = b.poser();
  const lu = () => b.externes.lire(cle, 0, ANGLE)?.[2] ?? null;
  assert.deepEqual(b.externes.lire(cle, 0, ANGLE), Uint8Array.of(0, 0, 90, 0));
  assert.equal(b.externes.lire(cle, 0, 0x55), null);
  assert.equal(b.externes.lire(cle, 2, ANGLE), null);
  assert.equal(b.externes.lire('ext:99', 0, ANGLE), null);
  b.externes.enMarche(true);
  // The program writes 50 while 7 is on its way: 7 comes last.
  b.externes.changer(cle, 0, ANGLE, [0, 0, 7, 0]);
  b.dire(cle, ANGLE, [0, 0, 50, 0]);
  assert.deepEqual(b.appels, [['ecriture', 0, ANGLE, Uint8Array.of(0, 0, 50, 0)]]);
  assert.equal(lu(), 7);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 8, 0]);
  assert.equal(lu(), 8, 'the one that waits, over the one on its way');
  b.lire();
  b.lire();
  assert.equal(lu(), 8);
  b.dire(cle, ANGLE, [0, 0, 60, 0]);
  assert.equal(lu(), 60);
  // Plugged again: its first values, before the engine knows it.
  b.externes.brancher(cle, false);
  b.externes.brancher(cle, true);
  assert.equal(lu(), 90);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 9, 0]);
  assert.equal(lu(), 9);
  b.externes.reposer(cle, [{ classe: SERVO, registres: [[ACTIF, [1], true]] }]);
  assert.equal(lu(), null);
});

test('the bytes that it gives are those of who gets them', () => {
  const b = banc();
  const recus = [];
  const services = [servo()];
  const cle = b.externes.poser(
    { nom: 'Servo', services },
    { surEcriture: (_, numero, octets) => recus.push(octets) },
  );
  b.externes.enMarche(true);
  b.dire(cle, ANGLE, [0, 0, 8, 0]);
  recus[0].fill(1);
  b.externes.lire(cle, 0, ANGLE).fill(2);
  b.externes.changer(cle, 0, ACTIF, [1]);
  b.externes.lire(cle, 0, ACTIF).fill(3);
  assert.deepEqual([...b.externes.lire(cle, 0, ANGLE)], [0, 0, 8, 0]);
  assert.deepEqual([...b.externes.lire(cle, 0, ACTIF)], [1]);
});

test('unplugged, it stays so for the next program; plugged again, it has its first values, and says so', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.dire(cle, ANGLE, [0, 0, 8, 0]);
  b.externes.brancher(cle, false);
  // The engine has not read it yet: what the program writes meanwhile comes before.
  b.dire(cle, ANGLE, [0, 0, 9, 0]);
  assert.deepEqual(
    b.appels.map(([genre]) => genre),
    ['ecriture', 'ecriture'],
  );
  assert.deepEqual(b.lire(), [[{ genre: 'retirer', cle }]]);
  assert.deepEqual(b.appels.slice(2), [['branchement', false]]);
  assert.equal(b.externes.liste[0].branche, false);
  // Nothing is told of it any more, even if something came.
  b.dire(cle, ANGLE, [0, 0, 10, 0]);
  b.dire(cle, 0x80, [], true, { genre: 'commande' });
  assert.equal(b.appels.length, 3);
  b.externes.enMarche(false);
  assert.equal(b.externes.etat()[0].branche, false);

  b.appels.length = 0;
  b.externes.enMarche(true);
  b.externes.brancher(cle, true);
  assert.equal(b.externes.liste[0].branche, true);
  // What the program wrote before it was unplugged is not told after.
  b.dire(cle, ANGLE, [0, 0, 8, 0]);
  assert.deepEqual(b.appels, []);
  const [[{ genre, module }]] = b.lire();
  assert.equal(genre, 'poser');
  assert.equal(module.branche, true);
  assert.deepEqual(b.registre(ANGLE, 0, module), [0, 0, 90, 0]);
  assert.deepEqual(b.appels, [['branchement', true]]);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 90, 0]);
  // Already so: nothing.
  b.externes.brancher(cle, true);
  assert.deepEqual(b.lire(), []);
});

test('started afresh: its first values, told unplugged then plugged', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.dire(cle, ANGLE, [0, 0, 12, 0]);
  b.externes.changer(cle, 1, ANGLE, [0, 0, 7, 0]);
  b.externes.evenement(cle, 0, 1, []);
  b.externes.enMarche(false);
  b.appels.length = 0;
  const [{ appareils, version }] = b.externes.etat();
  b.externes.repartir(cle);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 90, 0]);
  assert.deepEqual(b.registre(ANGLE, 1), [0, 0, 90, 0]);
  assert.deepEqual(b.appels, [
    ['branchement', false],
    ['branchement', true],
  ]);
  const [module] = b.externes.etat();
  assert.deepEqual([module.appareils, module.branche], [appareils, true]);
  assert.ok(module.version > version, 'the engine takes it for another one');
  // The next program does not get the event.
  b.externes.enMarche(true);
  assert.deepEqual(b.lire(), []);
  b.dire(cle, ANGLE, [0, 0, 3, 0]);
  assert.equal(b.appels.length, 3, 'heard');
  b.externes.repartir('ext:99');
});

test('started afresh while unplugged by its extension: plugged, told once', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.brancher(cle, false, { parExtension: true });
  b.appels.length = 0;
  b.externes.repartir(cle);
  assert.deepEqual(b.appels, [['branchement', true]]);
  assert.equal(b.externes.liste[0].branche, true);
  assert.equal(b.changements.at(-1)[0].branche, true, 'the panel is told');
});

test('started afresh while unplugged by the pupil: it stays so until they plug it', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.changer(cle, 0, ANGLE, [0, 0, 7, 0]);
  b.externes.brancher(cle, false);
  b.appels.length = 0;
  for (let i = 0; i < 2; i++) b.externes.repartir(cle);
  assert.deepEqual(b.appels, []);
  assert.equal(b.externes.liste[0].branche, false);
  assert.equal(b.externes.etat()[0].branche, false, 'nor for the engine');
  b.externes.brancher(cle, true);
  assert.deepEqual(b.appels, [['branchement', true]]);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 90, 0], 'its first values');
  b.externes.repartir(cle);
  assert.equal(b.externes.liste[0].branche, true);
});

test('unplugged and plugged while a program computes: what was asked before is forgotten', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.changer(cle, 0, ACTIF, [1]);
  for (let i = 0; i < 50; i++) {
    b.externes.changer(cle, 0, ANGLE, [0, 0, i, 0]);
    b.externes.brancher(cle, false);
    b.externes.brancher(cle, true);
  }
  b.externes.changer(cle, 1, ANGLE, [0, 0, 7, 0]);
  b.lire();
  const [lot] = b.lire();
  assert.deepEqual(
    lot.map((op) => op.genre),
    ['poser', 'registre'],
  );
  assert.deepEqual(b.appels, [
    ['branchement', false],
    ['branchement', true],
  ]);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 90, 0]);
  assert.deepEqual(b.registre(ANGLE, 1), [0, 0, 7, 0]);
});

test('a module of kit A plugged again: what it asks for then leaves with its first values', () => {
  const b = banc();
  const dits = [];
  const cle = b.externes.poser(
    { nom: 'Slider', services: [servo()], emplacement: 'Slider1' },
    {
      surBranchement(oui) {
        dits.push(oui);
        if (oui) b.externes.changer('Slider1', 0, ANGLE, [0, 0, 60, 0]);
      },
    },
  );
  const genres = (lots) => lots.map((lot) => lot.map(({ genre }) => genre));
  b.externes.enMarche(true);
  b.externes.brancher(cle, false);
  b.lire();
  assert.deepEqual(dits.splice(0), [false]);
  b.externes.brancher(cle, true);
  assert.deepEqual(genres(b.lire()), [['poser', 'registre']]);
  assert.deepEqual(dits.splice(0), [true], 'once');
  assert.deepEqual(b.registre(ANGLE), [0, 0, 60, 0]);
  // Before the engine has read that it was unplugged.
  b.externes.brancher(cle, false);
  b.externes.brancher(cle, true);
  assert.deepEqual(genres([...b.lire(), ...b.lire()]), [['retirer'], ['poser', 'registre']]);
  assert.deepEqual(dits.splice(0), [false, true]);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 60, 0]);
  // When nothing runs.
  b.externes.enMarche(false);
  b.externes.brancher(cle, false);
  b.externes.brancher(cle, true);
  assert.deepEqual(dits, [false, true], 'each once');
  assert.deepEqual(b.registre(ANGLE), [0, 0, 60, 0]);
});

test('relaunched: the same ids, new services, plugged or not as before', () => {
  const b = banc();
  const cle = b.poser();
  const { appareils, version } = b.externes.etat()[0];
  b.externes.changer(cle, 0, ANGLE, [0, 0, 5, 0]);
  b.externes.brancher(cle, false);
  b.externes.reposer(cle, [servo(45)]);
  const [module] = b.externes.etat();
  assert.deepEqual(module.appareils, appareils);
  assert.ok(module.version > version);
  assert.equal(module.branche, false);
  assert.equal(module.services.length, 1);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 45, 0]);
  assert.deepEqual(b.appels, [['branchement', false]]);
});

test('plugged or not: told in turn, whatever the engine has read', () => {
  const b = banc();
  const cle = b.poser();
  const brancher = (oui) => b.externes.brancher(cle, oui);
  const dits = () => b.appels.splice(0).map(([, oui]) => oui);
  // Without a program: at once.
  brancher(false);
  brancher(true);
  assert.deepEqual(dits(), [false, true]);

  b.externes.enMarche(true);
  brancher(false); // on its way
  brancher(true);
  brancher(false);
  b.lire();
  assert.deepEqual(dits(), [false]);
  b.lire();
  assert.deepEqual(dits(), [], 'plugged and unplugged before the engine looked');
  brancher(true); // on its way
  brancher(false);
  b.lire();
  b.lire();
  assert.deepEqual(dits(), []);
  brancher(true);
  b.lire();
  assert.deepEqual(dits(), [true]);
  // The program ends before the engine reads it.
  brancher(false);
  assert.deepEqual(dits(), []);
  b.externes.enMarche(false);
  assert.deepEqual(dits(), [false]);
});

test('relaunched while its unplugging is on its way: plugged again, nothing is told', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.brancher(cle, false, { parExtension: true });
  b.externes.reposer(cle, [servo(45)]);
  b.lire();
  b.lire();
  assert.deepEqual(b.appels, []);
  b.dire(cle, ANGLE, [0, 0, 1, 0]);
  assert.equal(b.appels.length, 1, 'it hears the program');
});

test('relaunched, a module that its extension had unplugged is plugged again, while a program runs too', () => {
  const b = banc();
  const cle = b.poser();
  b.externes.enMarche(true);
  b.externes.brancher(cle, false, { parExtension: true });
  b.lire();
  assert.equal(b.externes.liste[0].branche, false);
  b.externes.reposer(cle, [servo(45)]);
  assert.equal(b.externes.liste[0].branche, true);
  const [[{ genre, module }]] = b.lire();
  assert.deepEqual([genre, module.branche], ['poser', true]);
  // By the pupil: it stays unplugged.
  b.externes.brancher(cle, false);
  b.lire();
  b.externes.brancher(cle, false, { parExtension: true });
  b.externes.reposer(cle, [servo(45)]);
  assert.equal(b.externes.liste[0].branche, false);
});

test('the list: the same while nothing changes; it blinks for two seconds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = banc();
  const cle = b.poser();
  const { liste } = b.externes;
  assert.deepEqual(liste, [{ cle, nom: 'Servo', branche: true, identifie: false }]);
  b.externes.changer(cle, 0, ANGLE, [0, 0, 5, 0]);
  assert.equal(b.externes.liste, liste);
  assert.equal(b.changements.length, 1);
  b.externes.enMarche(true);
  b.dire(cle, 0x81, [], true, { genre: 'identifier' });
  assert.equal(b.externes.liste[0].identifie, true);
  const clignote = b.externes.liste;
  t.mock.timers.tick(1500);
  b.dire(cle, 0x81, [], true, { genre: 'identifier' });
  assert.equal(b.externes.liste, clignote, 'asked for in a loop, it is told once');
  assert.equal(b.changements.length, 2);
  t.mock.timers.tick(1500);
  assert.equal(b.externes.liste[0].identifie, true);
  t.mock.timers.tick(500);
  assert.equal(b.externes.liste[0].identifie, false);
  b.externes.retirer(cle);
  assert.deepEqual(b.changements.at(-1), []);
});

test('started afresh while it blinks: it does not blink any more', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = banc();
  const cle = b.poser();
  const clignoter = () => {
    b.externes.enMarche(true);
    b.dire(cle, 0x81, [], true, { genre: 'identifier' });
    assert.equal(b.externes.liste[0].identifie, true);
    b.externes.enMarche(false);
  };
  clignoter();
  t.mock.timers.tick(1500);
  b.externes.repartir(cle);
  assert.equal(b.externes.liste[0].identifie, false);
  // The end of the former one is not that of the next one.
  clignoter();
  t.mock.timers.tick(1000);
  assert.equal(b.externes.liste[0].identifie, true);
  t.mock.timers.tick(1000);
  assert.equal(b.externes.liste[0].identifie, false);
});

test('beyond the limits of the line, a clear refusal, and nothing changes', () => {
  const b = banc();
  const cle = b.poser();
  const registre = (numero, taille) => [numero, new Array(taille).fill(0), true];
  const avec = (registres) => [{ classe: SERVO, registres }];
  for (const [services, message] of [
    [[], /1 to 8 services/],
    [Array.from({ length: 9 }, () => servo()), /1 to 8 services/],
    [avec(Array.from({ length: 41 }, (_, i) => registre(i, 1))), /40 registers at most/],
    [avec([registre(1, 237)]), /236 bytes at most/],
    [avec([registre(0x1000, 1)]), /register 4096/],
  ]) {
    assert.throws(() => b.poser({ services }), message);
    assert.throws(() => b.externes.reposer(cle, services), message);
  }
  assert.throws(() => b.poser({ appareils: 0 }), /0 devices/);
  assert.throws(() => b.externes.changer(cle, 0, ANGLE, new Array(237)), /236 bytes at most/);
  assert.throws(() => b.externes.changer(cle, 0, 0x55, [1]), /no register 85 in the service 0/);
  assert.throws(() => b.externes.changer(cle, 2, ANGLE, [1]), /no service 2/);
  assert.throws(() => b.externes.evenement(cle, 2, 1, []), /no service 2/);
  assert.throws(() => b.externes.evenement(cle, 0, 256, []), /event 256/);
  assert.throws(() => b.externes.evenement(cle, 0, 1, new Array(237)), /236 bytes at most/);
  // Of a module already taken away: nothing.
  b.externes.changer('ext:99', 0, ANGLE, [1]);
  b.externes.evenement('ext:99', 0, 1, []);
  b.externes.brancher('ext:99', false);
  b.externes.reposer('ext:99', [servo()]);
  b.externes.retirer('ext:99');
  assert.equal(b.externes.liste.length, 1);
  assert.deepEqual(b.registre(ANGLE), [0, 0, 90, 0]);
});
