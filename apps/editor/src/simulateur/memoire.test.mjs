import assert from 'node:assert/strict';
import test from 'node:test';
import { NB_VOISINS, PLACES_NOTES, TAILLE_LIENS, coteMoteur, creerMemoire } from './memoire.mjs';

const ligne = (valeur) => new Uint8Array(120).fill(valeur);

test('the engine reads the settings of the page', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(moteur.reglage('temperature'), 21.5);
  assert.equal(moteur.reglage('humidite'), 45);
  assert.equal(moteur.reglage('pression'), 1013);
  page.regler('temperature', -3.25);
  assert.equal(moteur.reglage('temperature'), -3.25);
  assert.equal(page.reglage('temperature'), -3.25);
  assert.throws(() => page.regler('vent', 3), /unknown name "vent"/);
});

test('a new memory has nothing to wake up the engine for', () => {
  const page = creerMemoire();
  const debut = performance.now();
  coteMoteur(page.tampon).attendre(50);
  assert.ok(performance.now() - debut >= 45);
  page.renouveler();
  const suite = performance.now();
  coteMoteur(page.tampon).attendre(50);
  assert.ok(performance.now() - suite >= 45);
});

test('the board turns until the pupil changes its attitude', () => {
  const page = creerMemoire({ horloge: () => 1000 });
  page.declencher('tourner');
  page.regler('aimant', 50);
  assert.equal(page.reglage('tourner'), 1000, 'a magnet does not stop it');
  page.regler('cap', 90);
  assert.equal(page.reglage('tourner'), -Infinity);
  page.declencher('secousse');
  page.regler('tangage', 10);
  assert.equal(page.reglage('secousse'), 1000, 'a shake lasts its time');
});

test('the page gets the image once per change', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(page.lireImage(), null);
  moteur.montrer(ligne(0x57), 239);
  const image = page.lireImage();
  assert.equal(image.length, 28800);
  assert.equal(image[28799], 0x57);
  assert.equal(image[28679], 0);
  assert.equal(page.lireImage(), null);
  moteur.demarrer();
  assert.equal(page.lireImage()[28799], 0);
});

test('the page gets the LED', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.allumer(5);
  assert.deepEqual(page.lireLed(), { rouge: true, vert: false, bleu: true });
  moteur.demarrer();
  assert.deepEqual(page.lireLed(), { rouge: false, vert: false, bleu: false });
});

test('the output waits only for what is not displayed', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  const bloc = 'x'.repeat(200 * 1024);
  // Would wait for ever, if what is displayed did not count.
  for (let i = 0; i < 20; i++) {
    moteur.envoye(bloc);
    page.accuser(bloc);
  }
});

test('the next engine has the settings, and the former one cannot change anything', () => {
  const page = creerMemoire();
  const ancien = coteMoteur(page.tampon);
  page.regler('pression', 950);
  ancien.montrer(ligne(0x11), 0);
  ancien.allumer(2);
  page.lireImage();

  page.renouveler();
  const nouveau = coteMoteur(page.tampon);
  ancien.montrer(ligne(0x22), 0);
  ancien.allumer(7);
  assert.equal(nouveau.reglage('pression'), 950);
  assert.equal(page.lireImage(), null, 'the image stays');
  assert.deepEqual(page.lireLed(), { rouge: false, vert: true, bleu: false });

  nouveau.demarrer();
  assert.ok(page.lireImage().every((octet) => octet === 0));
  assert.deepEqual(page.lireLed(), { rouge: false, vert: false, bleu: false });
});

// The time of the page, chosen by the test.
function creerHeure() {
  const heure = () => heure.t;
  heure.t = 1000;
  return heure;
}

test('the engine gets the changes of the buttons one by one, with their time', () => {
  const heure = creerHeure();
  const page = creerMemoire({ horloge: heure });
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  page.appuyer('UP');
  page.appuyer('UP');
  heure.t = 1030;
  page.relacher('UP');
  heure.t = 1500;
  assert.equal(moteur.changement(999), null);
  assert.deepEqual(moteur.changement(1500), { bouton: 'UP', appuye: true, temps: 1000 });
  assert.equal(moteur.changement(1029), null);
  assert.deepEqual(moteur.changement(1500), { bouton: 'UP', appuye: false, temps: 1030 });
  assert.equal(moteur.changement(1500), null);
  assert.throws(() => page.appuyer('C'), /unknown name "C"/);
});

test('a program starts with the buttons as they are held', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  page.appuyer('A');
  page.appuyer('B');
  page.relacher('A');
  assert.deepEqual(moteur.demarrer(), ['B']);
  assert.equal(moteur.changement(Infinity), null);
  page.relacher('B');
  assert.equal(moteur.changement(Infinity).appuye, false);

  page.appuyer('MENU');
  page.renouveler();
  assert.deepEqual(coteMoteur(page.tampon).demarrer(), ['MENU']);
});

test('a full queue keeps the first changes and the last state', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  for (let i = 0; i < 50; i++) {
    page.appuyer('A');
    page.relacher('A');
  }
  page.appuyer('LEFT');
  page.appuyer('A');
  const recus = [];
  for (let c; (c = moteur.changement(Infinity));) recus.push(c);
  assert.ok(recus.length >= 64);
  assert.equal(recus.findLast((c) => c.bouton === 'A').appuye, true);
  assert.equal(recus.findLast((c) => c.bouton === 'LEFT').appuye, true);
  page.relacher('A');
  assert.equal(moteur.changement(Infinity).appuye, false);
});

test('a change that came before the wait is not waited for', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  moteur.changement(Infinity);
  page.appuyer('A');
  const debut = performance.now();
  moteur.attendre(5000);
  assert.ok(performance.now() - debut < 1000);
});

test('a wire to GND set after the board was looked at is not waited for', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  moteur.regarder();
  assert.equal(moteur.reglage('masseP1'), 0);
  // Set by the panel between the reading of the wires and the changes of the buttons.
  page.regler('masseP1', 1);
  assert.equal(moteur.changement(Infinity), null);
  const debut = performance.now();
  moteur.attendre(5000);
  assert.ok(performance.now() - debut < 1000);
});

test('a change is never later than the time of the engine, whose clock may be behind', () => {
  const heure = creerHeure();
  const page = creerMemoire({ horloge: heure });
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  heure.t = 1005;
  page.appuyer('A');
  assert.equal(moteur.changement(990, 1000), null);
  assert.deepEqual(moteur.changement(1000, 1000), { bouton: 'A', appuye: true, temps: 1000 });
});

test('the pins of the edge connector that the program uses, until the next one', () => {
  let maintenant = 1000;
  const page = creerMemoire({ horloge: () => maintenant });
  const moteur = coteMoteur(page.tampon);
  assert.equal(moteur.reglage('tensionP2'), 1.65);
  assert.equal(moteur.reglage('masseP1'), 0);
  assert.throws(() => page.regler('tensionP8', 1), /unknown name/);
  moteur.entree(1, true); // P1
  moteur.entree(3, true);
  moteur.entree(3, false);
  moteur.analogique(2); // P2
  moteur.signal(10, 1000, 0.25); // P10, until it changes
  moteur.signal(0, 50, 0.075, 1060); // P0, measured: until 1060
  const vues = () => page.lireBroches();
  assert.deepEqual(vues(), {
    entrees: ['P1'],
    analogiques: ['P2'],
    signaux: [
      { broche: 'P0', frequence: 50, rapport: 0.075 },
      { broche: 'P10', frequence: 1000, rapport: 0.25 },
    ],
  });
  maintenant = 1060;
  moteur.signal(10, 0);
  assert.deepEqual(vues().signaux, []);
  page.renouveler();
  assert.deepEqual(vues().entrees, ['P1'], 'kept until the next program starts');
  coteMoteur(page.tampon).demarrer();
  assert.deepEqual(vues(), { entrees: [], analogiques: [], signaux: [] });
});

test('the Jacdac modules: the engine says which, the page plugs, sets and reads them', () => {
  const page = creerMemoire({ horloge: () => 5000 });
  const moteur = coteMoteur(page.tampon);
  assert.deepEqual(page.lireJacdac().modules, []);
  moteur.demarrer();
  moteur.jacdac(['Slider1', 'RgbRing1', 'KeycapButton1']);
  assert.deepEqual(
    page.lireJacdac().modules.map((m) => [m.cle, m.branche]),
    [
      ['KeycapButton1', true],
      ['Slider1', true],
      ['RgbRing1', true],
    ],
  );
  page.regler('Slider1', 40);
  page.brancherJacdac('Slider1', false);
  assert.deepEqual(moteur.moduleJacdac('Slider1'), { branche: false, valeur: 40 });
  page.regler('RotaryButton1', -3);
  assert.equal(moteur.moduleJacdac('RotaryButton1').valeur, -3);
  page.brancherJacdac('Slider1', true);
  assert.equal(moteur.moduleJacdac('Slider1').branche, true);

  const pixels = Uint8Array.from({ length: 24 }, (_, i) => i);
  moteur.anneau('RgbRing1', pixels, 26);
  moteur.identifier('Slider1', 7000);
  const { modules } = page.lireJacdac();
  assert.deepEqual(modules[2].anneau, { pixels: [...pixels], luminosite: 26 });
  assert.equal(modules[1].identifie, true);
  assert.equal(modules[0].identifie, false);
  assert.equal(creerMemoire({ horloge: () => 8000 }).lireJacdac().modules.length, 0);

  // Kept for the panel until the next program starts, which plugs all its modules again.
  page.brancherJacdac('KeycapButton1', false);
  page.renouveler();
  const suivant = coteMoteur(page.tampon);
  assert.equal(page.lireJacdac().modules.length, 3);
  assert.equal(page.lireJacdac().modules[2].anneau.luminosite, 26);
  suivant.demarrer();
  assert.deepEqual(page.lireJacdac().modules, []);
  suivant.jacdac(['KeycapButton1']);
  assert.equal(suivant.moduleJacdac('KeycapButton1').branche, true);
});

test('the buttons of the Jacdac modules go through the queue of the buttons', () => {
  const page = creerMemoire({ horloge: () => 1234 });
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  page.appuyer('KeycapButton2');
  page.relacher('KeycapButton2');
  assert.deepEqual(moteur.changement(Infinity), {
    bouton: 'KeycapButton2',
    appuye: true,
    temps: 1234,
  });
  assert.equal(moteur.changement(Infinity).appuye, false);
});

test('the board has its address, random static, kept from one program to the next', () => {
  const page = creerMemoire();
  const adresse = page.adresse;
  assert.equal(adresse.length, 6);
  assert.equal(adresse[0] & 0xc0, 0xc0);
  assert.deepEqual(coteMoteur(page.tampon).adresse(), adresse);
  page.renouveler();
  assert.deepEqual(coteMoteur(page.tampon).adresse(), adresse);
  assert.notDeepEqual(creerMemoire().adresse, adresse);
});

test('the engine says that the program uses the radio, until the next one starts', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(page.radio, false);
  moteur.radio();
  assert.equal(page.radio, true);
  page.renouveler();
  assert.equal(page.radio, true);
  coteMoteur(page.tampon).demarrer();
  assert.equal(page.radio, false);
});

test('the other boards: the engine gets what changed, the next engine all of it', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  const autre = Uint8Array.of(0xc1, 2, 3, 4, 5, 6);
  const troisieme = Uint8Array.of(0xc9, 9, 9, 9, 9, 9);
  assert.deepEqual(moteur.voisins(), []);
  const etat = {
    depuis: 1234.5,
    intervalle: 30,
    connectable: false,
    adv: Uint8Array.of(2, 1, 6),
    resp: null,
  };
  page.voisin(autre, { etat });
  page.voisin(troisieme, { distance: 0.5 });
  assert.deepEqual(moteur.voisins(), [
    { adresse: autre, distance: 1, etat },
    { adresse: troisieme, distance: 0.5, etat: null },
  ]);
  assert.deepEqual(moteur.voisins(), []);
  page.voisin(autre, { distance: 3 });
  assert.deepEqual(moteur.voisins(), [{ adresse: autre, distance: 3, etat }]);
  const suite = { ...etat, depuis: 2000, connectable: true, resp: Uint8Array.of(1, 9) };
  page.voisin(autre, { etat: suite });
  assert.deepEqual(moteur.voisins(), [{ adresse: autre, distance: 3, etat: suite }]);
  const arret = {
    depuis: 2500,
    intervalle: 0,
    connectable: false,
    adv: new Uint8Array(0),
    resp: null,
  };
  page.voisin(autre, { etat: { ...arret, adv: null } });
  assert.deepEqual(moteur.voisins(), [{ adresse: autre, distance: 3, etat: arret }]);
  page.voisin(autre, { etat: suite });
  page.renouveler();
  assert.deepEqual(coteMoteur(page.tampon).voisins(), [
    { adresse: autre, distance: 3, etat: suite },
    { adresse: troisieme, distance: 0.5, etat: null },
  ]);
});

test('a full air gives the place of the board silent for the longest to a new one', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  const adresse = (n) => Uint8Array.of(0xc0, 0, 0, 0, 0, n);
  const etat = (depuis, intervalle) => ({
    depuis,
    intervalle,
    connectable: false,
    adv: Uint8Array.of(2, 1, 6),
    resp: null,
  });
  for (let n = 0; n < NB_VOISINS; n++) page.voisin(adresse(n), { etat: etat(100 + n, 30) });
  moteur.voisins();
  page.voisin(adresse(99), { etat: etat(500, 30), distance: 2 });
  assert.deepEqual(moteur.voisins(), [], 'they all advertise: no place');
  // As tabs reloaded: their old boards are silent.
  page.voisin(adresse(5), { etat: etat(400, 0) });
  page.voisin(adresse(3), { etat: etat(300, 0) });
  moteur.voisins();
  page.voisin(adresse(99), { etat: etat(500, 30) });
  assert.deepEqual(moteur.voisins(), [{ adresse: adresse(99), distance: 1, etat: etat(500, 30) }]);
  page.voisin(adresse(5), { distance: 4 });
  assert.equal(moteur.voisins()[0].distance, 4, 'the other one keeps its place');
});

test('a new state of another board wakes up the engine that waits', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.regarder();
  page.voisin(Uint8Array.of(0xc1, 2, 3, 4, 5, 6), { distance: 2 });
  const debut = performance.now();
  moteur.attendre(1000);
  assert.ok(performance.now() - debut < 500);
});

const PAIR = Uint8Array.of(0xc1, 2, 3, 4, 5, 6);
const notification = (n, taille = 2) => ({
  type: 'notifier',
  lien: 1,
  a: n,
  octets: new Uint8Array(taille).fill(n),
});

test('the messages of the connections come in their order, whole, once', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  page.recevoir(PAIR, notification(1));
  page.recevoir(PAIR, notification(2, 500));
  const recus = moteur.messages();
  assert.deepEqual(
    recus.map(({ message }) => [message.a, message.octets.length]),
    [
      [1, 2],
      [2, 500],
    ],
  );
  assert.deepEqual(recus[1].adresse, PAIR);
  assert.ok(recus[1].message.octets.every((octet) => octet === 2));
  assert.deepEqual(moteur.messages(), []);
});

test('a full queue loses nothing: the page keeps the rest until the engine makes room', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  const total = Math.ceil((3 * TAILLE_LIENS) / 500);
  for (let n = 0; n < total; n++) page.recevoir(PAIR, notification(n % 256, 500));
  const recus = [];
  let tours = 0;
  for (;;) {
    const lus = moteur.messages();
    if (lus.length === 0) break;
    recus.push(...lus);
    tours += 1;
    // What the worker asks the page for.
    if (moteur.placeAttendue()) page.deposerTout();
  }
  assert.ok(tours > 1);
  assert.deepEqual(
    recus.map(({ message }) => message.a),
    Array.from({ length: total }, (_, n) => n % 256),
  );
  assert.equal(moteur.placeAttendue(), false);
  // The queue has gone round: it still works.
  page.recevoir(PAIR, notification(7));
  assert.equal(moteur.messages()[0].message.a, 7);
});

test('a message that came before the wait is not waited for', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  moteur.regarder();
  assert.deepEqual(moteur.messages(), []);
  // Between the look at the queue and the wait.
  page.recevoir(PAIR, notification(1));
  const debut = performance.now();
  moteur.attendre(5000);
  assert.ok(performance.now() - debut < 1000);
});

test('a program does not get the messages for the one before', () => {
  const page = creerMemoire();
  for (let n = 0; n < 200; n++) page.recevoir(PAIR, notification(1, 500));
  const moteur = coteMoteur(page.tampon);
  moteur.demarrer();
  assert.deepEqual(moteur.messages(), []);
  page.renouveler();
  const suivant = coteMoteur(page.tampon);
  page.deposerTout();
  assert.deepEqual(suivant.messages(), []);
});

test('the notes of the buzzer go to the page in their order, which is told once', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.deepEqual(page.lireNotes(), []);
  assert.equal(moteur.noter(10, 440, 30), true);
  assert.equal(moteur.noter(40, 440.5, Infinity), false, 'already told');
  assert.deepEqual(page.lireNotes(), [
    { debut: 10, hz: 440, fin: 30 },
    { debut: 40, hz: 440.5, fin: Infinity },
  ]);
  assert.deepEqual(page.lireNotes(), []);
  // More than the queue, over several readings.
  for (let i = 0; i < 3 * PLACES_NOTES; i++) {
    assert.equal(moteur.noter(i, i, i), true);
    assert.deepEqual(page.lireNotes(), [{ debut: i, hz: i, fin: i }]);
  }
  // The next engine starts with an empty one.
  moteur.noter(1, 1, 1);
  page.renouveler();
  assert.deepEqual(page.lireNotes(), []);
  assert.equal(coteMoteur(page.tampon).noter(2, 2, 2), true);
  assert.equal(page.lireNotes().length, 1);
});

test('too many notes: the last ones stay, and the engine never waits', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  const n = 2 * PLACES_NOTES + 5;
  for (let i = 0; i < n; i++) moteur.noter(i, i, i);
  const notes = page.lireNotes();
  assert.ok(notes.length >= PLACES_NOTES - 1 && notes.length <= PLACES_NOTES);
  notes.forEach(({ hz }, i) => assert.equal(hz, n - notes.length + i));
});

test('the page is muted at first; its choice stays for the next engines', () => {
  const page = creerMemoire();
  assert.equal(coteMoteur(page.tampon).ecoute(), false);
  page.ecouter(true);
  coteMoteur(page.tampon).demarrer();
  page.renouveler();
  assert.equal(coteMoteur(page.tampon).ecoute(), true);
  page.ecouter(false);
  assert.equal(coteMoteur(page.tampon).ecoute(), false);
});

test('the batches of the page wake the engine, which forgets none when its program starts', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(moteur.lotsModules(), moteur.lotsModules(), 'nothing is made without a batch');
  const lot = [{ genre: 'registre', cle: 'ext:1', code: 2, octets: Uint8Array.of(1, 255) }];
  moteur.regarder();
  page.deposerModules(lot);
  const debut = performance.now();
  moteur.attendre(2000);
  assert.ok(performance.now() - debut < 1000, 'it wakes up');
  moteur.demarrer();
  assert.deepEqual(moteur.lotsModules(), [[{ ...lot[0], octets: [1, 255] }]]);
  assert.equal(moteur.lotsModules().length, 0);
  // Taken back by the page, once nothing reads them any more.
  page.deposerModules(lot);
  page.annulerModules();
  assert.equal(moteur.lotsModules().length, 0);
  page.deposerModules([]);
  assert.deepEqual(moteur.lotsModules(), [[]]);
});

test('step by step: the engine gets the orders of the page, and a stop before them', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  page.ordonner('etape');
  assert.equal(moteur.attendreOrdre(), 'etape');
  page.ordonner('continuer');
  assert.equal(moteur.attendreOrdre(), 'continuer');
  // A stop passes first, and is taken.
  page.ordonner('etape');
  page.interrompre();
  assert.equal(moteur.attendreOrdre(), 'arret');
  assert.equal(moteur.interrompu(), false);
  assert.equal(moteur.attendreOrdre(), 'etape');
});

test('step by step: a pause is asked once, and going on takes it back', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(moteur.pauseDemandee(), false);
  page.ordonner('pause');
  assert.equal(moteur.pauseDemandee(), true);
  assert.equal(moteur.pauseDemandee(), false);
  page.ordonner('continuer');
  page.ordonner('pause'); // before the engine has read « continuer »
  assert.equal(moteur.attendreOrdre(), 'continuer');
  assert.equal(moteur.pauseDemandee(), true);
  page.ordonner('pause');
  page.ordonner('etape');
  assert.equal(moteur.pauseDemandee(), false);
});
