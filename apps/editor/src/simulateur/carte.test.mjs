import assert from 'node:assert/strict';
import test from 'node:test';
import { creerCarte } from './carte.mjs';
import { SANS_PAGE } from './courrier.mjs';
import { coteMoteur, creerMemoire, horlogeCommune } from './memoire.mjs';
import { trame } from './puces/jacdac.mjs';

const DESCENDANT = 2;

// A board whose time is `heure.t`. The clock of the page is ahead by `avance` ms;
// heure.ensuite() is called once, just after the engine has read its clock.
function creer({ avance = 0 } = {}) {
  const heure = { t: 1000, ensuite: null };
  const horloge = () => {
    const { t, ensuite } = heure;
    heure.ensuite = null;
    ensuite?.();
    return t;
  };
  const page = creerMemoire({ horloge: () => heure.t + avance });
  const carte = creerCarte({ memoire: coteMoteur(page.tampon), horloge });
  const ligne = carte.ecouter(carte.broche('A_BUTTON'), DESCENDANT);
  assert.equal(carte.suivant(), -1);
  return { heure, page, carte, ligne };
}

// dormir() for real: it must not wait while a change has not been given.
function dureeDeDormir(carte) {
  const debut = performance.now();
  carte.dormir(carte.reel() + 1000, () => {});
  return performance.now() - debut;
}

for (const avance of [0, 5, -5]) {
  test(`a press is given before a wait, the clock of the page at ${avance} ms`, () => {
    const { page, carte, ligne } = creer({ avance });
    page.appuyer('A');
    assert.equal(carte.suivant(), ligne);
  });
}

test('a press that lands after the engine has read its clock is not slept on', () => {
  const { heure, page, carte, ligne } = creer();
  heure.ensuite = () => {
    heure.t += 0.5;
    page.appuyer('A');
  };
  const premier = carte.suivant();
  if (premier === -1) assert.ok(dureeDeDormir(carte) < 500);
  assert.equal(premier === -1 ? carte.suivant() : premier, ligne);
});

test('a press between suivant() and dormir() is not slept on', () => {
  const { page, carte, ligne } = creer({ avance: 5 });
  page.appuyer('A');
  assert.ok(dureeDeDormir(carte) < 500);
  assert.equal(carte.suivant(), ligne);
});

test('a press after the time of a timer comes after its callback', () => {
  const { heure, page, carte, ligne } = creer();
  carte.armer(16, 20, true);
  heure.t += 30;
  page.appuyer('A');
  heure.t += 10;
  assert.equal(carte.suivant(), 16);
  carte.fini();
  assert.equal(carte.suivant(), ligne);
});

test('the time that the program reads never goes back', () => {
  const { heure, carte } = creer();
  carte.armer(16, 20, false);
  heure.t += 25;
  let lu = -Infinity;
  const lire = () => {
    const t = carte.temps();
    assert.ok(t >= lu, `${t} after ${lu}`);
    lu = t;
  };
  // Each callback lasts 30 ms, longer than its period.
  for (let i = 0; i < 6; i++) {
    // -1: the program has its turn between the late callbacks.
    if (carte.suivant() === -1) {
      lire();
      continue;
    }
    lire();
    heure.t += 30;
    lire();
    carte.fini();
  }
  lire();
});

// A board with a radio: { heure, page, carte, annonces }, its clock from 1000 on.
function avecRadio() {
  const heure = { t: 1000 };
  const page = creerMemoire({ horloge: () => heure.t });
  const annonces = [];
  const carte = creerCarte({
    memoire: coteMoteur(page.tampon),
    horloge: () => heure.t,
    courrier: { ...SANS_PAGE, annonce: (etat) => annonces.push(etat) },
  });
  return { heure, page, carte, annonces };
}
const AUTRE = Uint8Array.of(0xc1, 2, 3, 4, 5, 6);
const ADV = Uint8Array.of(2, 1, 6);

test('the radio: the address of the board, and the page knows that it is used', () => {
  const { page, carte } = avecRadio();
  assert.deepEqual(carte.radio.adresse, page.adresse);
  assert.equal(page.radio, false);
  carte.radio.activer(true);
  assert.equal(page.radio, true);
});

test('an advertisement of the board goes to the page, in the time of the page', () => {
  const { heure, carte, annonces } = avecRadio();
  carte.radio.activer(true);
  heure.t = 1500;
  carte.radio.annoncer(100000, ADV, null, false);
  assert.equal(annonces.length, 1);
  assert.equal(annonces[0].depuis, 1500);
  assert.equal(annonces[0].intervalle, 100);
});

test('what the other boards advertise comes as callbacks of the radio, in the order of time', () => {
  const { heure, page, carte } = avecRadio();
  carte.radio.activer(true);
  carte.radio.irq(true);
  page.voisin(AUTRE, {
    etat: { depuis: 1000, intervalle: 100, connectable: false, adv: ADV, resp: null },
  });
  carte.radio.scanner(1000, 30000, 30000, false);
  carte.armer(16, 150, true);
  heure.t = 1300;
  const vus = [];
  const series = [];
  for (let serie = 0; serie < 10; serie++) {
    const avant = vus.length;
    for (let n = carte.suivant(); n !== -1; n = carte.suivant()) {
      vus.push(n === carte.radio.numero ? carte.radio.lire().evenement : n);
      carte.fini();
    }
    if (vus.length > avant) series.push(vus.length - avant);
    // The program waits a little: the radio may give its next event.
    carte.dormir(0, () => {});
  }
  // Results at about 0, 100 and 200 ms; the timer at 150.
  assert.deepEqual(vus, [5, 5, 16, 5]);
  // One event of the radio per wait of the program, which runs between them.
  assert.deepEqual(series, [1, 2, 1]);
});

test('without a handler, the events of the radio are lost', () => {
  const { heure, page, carte } = avecRadio();
  carte.radio.activer(true);
  page.voisin(AUTRE, {
    etat: { depuis: 1000, intervalle: 100, connectable: false, adv: ADV, resp: null },
  });
  carte.radio.scanner(1000, 30000, 30000, false);
  heure.t = 1300;
  assert.equal(carte.suivant(), -1);
  carte.radio.irq(true);
  assert.equal(carte.suivant(), -1);
  // Those that come next are given.
  heure.t = 1450;
  assert.equal(carte.suivant(), carte.radio.numero);
});

test('a board that scans sleeps until the next event of the air', () => {
  const page = creerMemoire();
  // The real clock: the board waits for real.
  const vraie = creerCarte({ memoire: coteMoteur(page.tampon), horloge: () => performance.now() });
  vraie.radio.activer(true);
  vraie.radio.irq(true);
  vraie.radio.scanner(150, 30000, 30000, false);
  const debut = performance.now();
  vraie.dormir(vraie.reel() + 1000, () => {});
  const duree = performance.now() - debut;
  assert.ok(duree >= 100 && duree < 400, `${duree} ms`);
});

test('what a program writes in a module of the page is told while it goes on sleeping', () => {
  const dits = [];
  const id = [226, 1, 2, 3, 4, 5, 6, 7];
  const module = {
    ...{ cle: 'ext:1', produit: null, branche: true, version: 1 },
    appareils: [{ id, premiereAnnonce: 37 }],
    services: [{ classe: 7, registres: [[2, [0], true]] }],
  };
  const carte = creerCarte({
    memoire: coteMoteur(creerMemoire().tampon),
    horloge: horlogeCommune,
    externes: [module],
    courrier: { ...SANS_PAGE, jacdac: ({ octets }) => dits.push(octets[0]) },
  });
  const ecrire = (valeur) =>
    carte.jacdac.ecrire(trame(id, 1, [{ index: 1, commande: 0x2002, charge: [valeur] }]));
  carte.suivant();
  ecrire(1);
  ecrire(2);
  // Both, before the end of the sleep: it wakes up for the second one.
  const fin = carte.reel() + 3000;
  while (dits.length < 2 && carte.dormir(fin, () => {}));
  assert.deepEqual(dits, [1, 2]);
});

// The step by step: ten minutes pass for the page while the program is stopped.
const ARRET = 600_000;

test('a stop of the step by step does not exist for the clock of the program', () => {
  const { heure, carte } = creer();
  const avant = carte.temps();
  carte.figer();
  heure.t += ARRET;
  carte.reprendre();
  assert.equal(carte.temps(), avant);
  heure.t += 5;
  assert.equal(carte.temps(), avant + 5);
});

test('after a stop, a timer comes at its time, and only once', () => {
  const { heure, carte } = creer();
  carte.armer(16, 100, false);
  carte.figer();
  heure.t += ARRET;
  carte.reprendre();
  assert.equal(carte.suivant(), -1);
  heure.t += 99;
  assert.equal(carte.suivant(), -1);
  heure.t += 1;
  assert.equal(carte.suivant(), 16);
  carte.fini();
  assert.equal(carte.suivant(), -1);
});

test('a button pressed during a stop is seen once, at the time of the stop', () => {
  const { heure, page, carte, ligne } = creer();
  heure.t += 10;
  // Not temps(): a time that was read would be kept, whatever that of the press.
  const arret = carte.reel();
  carte.figer();
  heure.t += 1000;
  page.appuyer('A');
  heure.t += ARRET;
  carte.reprendre();
  heure.t += 30;
  assert.equal(carte.suivant(), ligne);
  assert.equal(carte.temps(), arret);
  assert.equal(carte.lireBroche(carte.broche('A_BUTTON')), 0);
  carte.fini();
  assert.equal(carte.suivant(), -1);
});

test('a click during a stop is held a moment, for a program that reads the level', () => {
  const { heure, page, carte, ligne } = creer();
  const broche = carte.broche('A_BUTTON');
  carte.figer();
  page.appuyer('A');
  heure.t += 80;
  page.relacher('A');
  heure.t += 500;
  carte.reprendre();
  // Even when the program computes for a long time before it looks at the board.
  heure.t += 300;
  assert.equal(carte.suivant(), ligne);
  // The wait is from then.
  carte.fini();
  assert.equal(carte.lireBroche(broche), 0);
  heure.t += 199;
  assert.equal(carte.suivant(), -1);
  assert.equal(carte.lireBroche(broche), 0);
  heure.t += 1;
  assert.equal(carte.suivant(), -1);
  assert.equal(carte.lireBroche(broche), 1);
});

// A click of a button while the program is stopped, then the program goes on.
function cliqueArretee({ heure, page, carte }, nom = 'A', continuer = false) {
  carte.figer();
  page.appuyer(nom);
  heure.t += 80;
  page.relacher(nom);
  heure.t += 500;
  carte.reprendre(continuer);
  // As value() does: all that has happened, before the level is read.
  while (carte.suivant() !== -1) carte.fini();
}
// A stop of the step by step: the end of a step, and the start of the next one.
// ici: the place of the program; a click is made in cliqueArretee() at the place undefined.
function arreter({ carte }, ici, continuer = false) {
  carte.figer(ici);
  carte.reprendre(continuer);
}

test('a click read by the program is released when it comes back to the line that read it', () => {
  const banc = creer();
  const { carte } = banc;
  const broche = carte.broche('A_BUTTON');
  cliqueArretee(banc);
  assert.equal(carte.lireBroche(broche), 0);
  for (const ligne of ['2', '3', '4']) {
    arreter(banc, ligne);
    assert.equal(carte.lireBroche(broche), 0);
  }
  arreter(banc);
  assert.equal(carte.lireBroche(broche), 1);
});

test('a read made in the callback of a pin is not one of the program', () => {
  const banc = creer();
  const { carte } = banc;
  const broche = carte.broche('A_BUTTON');
  carte.ecouter(broche, 3);
  carte.figer();
  banc.page.appuyer('A');
  banc.page.relacher('A');
  banc.heure.t += 80;
  carte.reprendre();
  carte.suivant();
  assert.equal(carte.lireBroche(broche), 0);
  carte.fini();
  for (let i = 0; i < 3; i++) arreter(banc);
  assert.equal(carte.lireBroche(broche), 0);
});

test('a read made for another button of steami.Buttons does not count', () => {
  const banc = creer();
  const { carte } = banc;
  const broche = carte.broche('A_BUTTON');
  cliqueArretee(banc);
  carte.demander('UP');
  assert.equal(carte.lireBroche(broche), 0);
  arreter(banc);
  carte.demander('A');
  assert.equal(carte.lireBroche(broche), 0);
  arreter(banc);
  assert.equal(carte.lireBroche(broche), 1);
});

test('the press and the release of a click are at least 25 ms apart for the program', () => {
  const banc = creer();
  const { carte } = banc;
  const debut = carte.reel();
  cliqueArretee(banc);
  assert.equal(carte.reel(), debut);
  carte.lireBroche(carte.broche('A_BUTTON'));
  arreter(banc);
  assert.equal(carte.reel(), debut + 25);
});

test('a click that the program has not read is kept from stop to stop', () => {
  const banc = creer();
  const broche = banc.carte.broche('A_BUTTON');
  cliqueArretee(banc);
  for (let i = 0; i < 5; i++) arreter(banc);
  assert.equal(banc.carte.lireBroche(broche), 0);
});

test('after « continuer », a read does not release a click before its time', () => {
  const banc = creer();
  const { heure, carte } = banc;
  const broche = carte.broche('A_BUTTON');
  cliqueArretee(banc, 'A', true);
  assert.equal(carte.lireBroche(broche), 0);
  arreter(banc, undefined, true);
  arreter(banc, undefined, true);
  assert.equal(carte.lireBroche(broche), 0);
  heure.t += 200;
  carte.suivant();
  assert.equal(carte.lireBroche(broche), 1);
});

test('a mouse button let go long after the program read it releases at once', () => {
  const banc = creer();
  const { page, carte } = banc;
  const broche = carte.broche('A_BUTTON');
  carte.figer();
  page.appuyer('A');
  carte.reprendre();
  carte.suivant();
  carte.fini();
  assert.equal(carte.lireBroche(broche), 0);
  arreter(banc);
  arreter(banc);
  assert.equal(carte.lireBroche(broche), 0); // still held by the mouse
  carte.figer();
  banc.heure.t += 500;
  page.relacher('A');
  carte.reprendre();
  carte.suivant();
  assert.equal(carte.lireBroche(broche), 1);
});

test('a read of the expander releases a click of the D-pad the same way', () => {
  const banc = creer();
  const bus = banc.carte.bus.I2CINT;
  const gpio = () => {
    bus.ecrire(0x20, [0x09]);
    return bus.lire(0x20, 1)[0];
  };
  const repos = gpio();
  cliqueArretee(banc, 'UP');
  const appuye = gpio();
  assert.notEqual(appuye, repos);
  arreter(banc, '2');
  assert.equal(gpio(), appuye);
  arreter(banc);
  assert.equal(gpio(), repos);
});

test('two clicks during one stop: an interrupt on both edges gets the four of them', () => {
  const { heure, page, carte } = creer();
  const broche = carte.broche('A_BUTTON');
  const ligne = carte.ecouter(broche, 3);
  const vus = [];
  const servir = () => {
    while (carte.suivant() === ligne) {
      vus.push(carte.lireBroche(broche));
      carte.fini();
    }
  };
  carte.figer();
  for (let i = 0; i < 2; i++) {
    page.appuyer('A');
    heure.t += 50;
    page.relacher('A');
    heure.t += 50;
  }
  carte.reprendre();
  servir();
  heure.t += 200;
  servir();
  assert.deepEqual(vus, [0, 1, 0, 1]);
});

test('a note is silent during a stop, then goes on with what remained of it', () => {
  const { heure, page, carte } = creer();
  carte.son(440, 100);
  heure.t += 30;
  carte.figer();
  heure.t += ARRET;
  carte.reprendre();
  assert.deepEqual(page.lireNotes(), [
    { debut: 1000, hz: 440, fin: 1100 },
    { debut: 1030, hz: 0, fin: Infinity },
    { debut: 1030 + ARRET, hz: 440, fin: 1100 + ARRET },
  ]);
  // Nothing is said again without a note that sounds.
  heure.t += 100;
  carte.figer();
  carte.reprendre();
  assert.deepEqual(page.lireNotes(), []);
});
