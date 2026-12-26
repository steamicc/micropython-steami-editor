// The two buttons of kit A, as the page plays them (bouton.mjs, rotatif.mjs), with a clock and a
// timer of the test: what a held button says, a page that was blocked included.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { creerMemoire } from '../memoire.mjs';
import { creerModulesExternes } from '../modulesExternes.mjs';
import { creerModulesKitA } from './modulesKitA.mjs';

const LECTURE = 0x101;
const NOMS = { 0x01: 'down', 0x02: 'up', 0x81: 'hold' };

// The first module of this kind, plugged by a program that runs. dits: its events, 'hold 500'.
function banc(t, genre) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let heure = 1000.25;
  t.mock.method(performance, 'now', () => heure);
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  const dits = [];
  const { evenement } = externes;
  externes.evenement = (cle, service, code, octets) => {
    const duree = octets.length ? ` ${Buffer.from(octets).readUInt32LE()}` : '';
    dits.push(`${cle === `${genre}1` ? '' : `${cle} `}${NOMS[code]}${duree}`);
    evenement(cle, service, code, octets);
  };
  const kit = creerModulesKitA({ externes });
  const service = genre === 'RotaryButton' ? 1 : 0;
  const b = {
    ...{ externes, kit },
    lancer(cles = [`${genre}1`]) {
      externes.enMarche(false);
      kit.accorder(cles, { neuf: true });
      externes.enMarche(true);
    },
    // Told since the last call.
    dits: () => dits.splice(0),
    // The time goes by; the page is blocked: no timer.
    bloquer: (ms) => (heure += ms),
    // The page is free: its timers are on time.
    passer(ms) {
      for (let i = 0; i < ms; i++) {
        heure += 1;
        t.mock.timers.tick(1);
      }
    },
    // One that is late runs now.
    reveiller: () => t.mock.timers.tick(500),
    octets: (cle = `${genre}1`, rang = service) =>
      Buffer.from(externes.lire(cle, rang, LECTURE)).toString('hex'),
    presser: (oui, cle = `${genre}1`) => assert.equal(kit.presser(cle, oui), true),
    panneau: () => kit.liste[0].panneau,
  };
  b.lancer();
  return b;
}

for (const genre of ['KeycapButton', 'RotaryButton']) {
  test(`${genre}: pressed, its register then down; released, up with its time`, (t) => {
    const b = banc(t, genre);
    assert.equal(b.octets(), '0000');
    b.presser(true);
    assert.equal(b.octets(), 'ffff');
    b.presser(true); // told once
    b.passer(120);
    b.presser(false);
    b.presser(false);
    assert.equal(b.octets(), '0000');
    assert.deepEqual(b.dits(), ['down', 'up 120']);
    b.passer(3000);
    assert.deepEqual(b.dits(), [], 'its timer is over');
  });

  test(`${genre}: held 1.6 s: down, 500, 1000, 1500, up 1600`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.passer(1600);
    assert.deepEqual(b.dits(), ['down', 'hold 500', 'hold 1000', 'hold 1500']);
    b.presser(false);
    assert.deepEqual(b.dits(), ['up 1600']);
  });

  test(`${genre}: the page blocked for 1.8 s: no hold is lost`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.passer(201);
    assert.deepEqual(b.dits(), ['down']);
    b.bloquer(1800);
    b.reveiller(); // at 2001 ms
    assert.deepEqual(b.dits(), ['hold 500', 'hold 1000', 'hold 1500', 'hold 2000']);
    b.passer(498);
    assert.deepEqual(b.dits(), []);
    b.passer(1);
    assert.deepEqual(b.dits(), ['hold 2500'], 'on time again');
    b.presser(false);
  });

  test(`${genre}: released just after a blocked page: the holds first, then up`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.bloquer(1100);
    b.presser(false);
    assert.deepEqual(b.dits(), ['down', 'hold 500', 'hold 1000', 'up 1100']);
    b.reveiller();
    assert.deepEqual(b.dits(), []);
  });

  test(`${genre}: the page blocked for 60 s: 20 holds at most, the last ones`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.bloquer(60_000);
    b.reveiller();
    b.bloquer(12);
    b.presser(false);
    const dits = b.dits();
    assert.deepEqual([dits[0], dits.at(-1)], ['down', 'up 60012']);
    assert.deepEqual(
      dits.slice(1, -1),
      Array.from({ length: 20 }, (_, i) => `hold ${50_500 + 500 * i}`),
    );
  });

  test(`${genre}: held when a new program starts: pressed, its time starts again`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.passer(700);
    b.lancer();
    assert.equal(b.octets(), 'ffff');
    b.dits();
    b.passer(499);
    assert.deepEqual(b.dits(), []);
    b.passer(101);
    b.presser(false);
    assert.deepEqual(b.dits(), ['hold 500', 'up 600']);
    assert.equal(b.octets(), '0000');
  });

  test(`${genre}: held while it is unplugged and plugged again: as with a new program`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.passer(700);
    b.externes.enMarche(false);
    b.dits();
    b.kit.brancher(`${genre}1`, false);
    b.passer(2000);
    assert.deepEqual(b.dits(), [], 'without power');
    b.kit.brancher(`${genre}1`, true);
    assert.equal(b.octets(), 'ffff');
    b.passer(600);
    b.presser(false);
    assert.deepEqual(b.dits(), ['down', 'hold 500', 'up 600']);
    // Released, then pressed, while it is unplugged.
    b.presser(true);
    b.kit.brancher(`${genre}1`, false);
    b.presser(false);
    b.kit.brancher(`${genre}1`, true);
    assert.equal(b.octets(), '0000');
    b.kit.brancher(`${genre}1`, false);
    b.presser(true);
    b.kit.brancher(`${genre}1`, true);
    assert.equal(b.octets(), 'ffff');
    b.presser(false);
  });

  test(`${genre}: held when a program without jacdac starts: released, and nothing more`, (t) => {
    const b = banc(t, genre);
    b.presser(true);
    b.lancer([]);
    b.dits();
    b.passer(1000);
    // The row has gone: the page releases it (Touche of PanneauExtension.jsx).
    b.presser(false);
    assert.deepEqual(b.dits(), []);
    b.lancer();
    assert.equal(b.octets(), '0000');
    assert.equal(b.panneau().controles.at(-1).valeur, false);
  });

  test(`${genre}: two of them held together: each its own time`, (t) => {
    const b = banc(t, genre);
    b.lancer([`${genre}1`, `${genre}2`]);
    b.presser(true);
    b.passer(300);
    b.presser(true, `${genre}2`);
    b.passer(300);
    b.presser(false);
    assert.deepEqual([b.octets(), b.octets(`${genre}2`)], ['0000', 'ffff']);
    b.passer(250);
    b.presser(false, `${genre}2`);
    const deux = `${genre}2`;
    assert.deepEqual(b.dits(), [
      ...['down', `${deux} down`, 'hold 500', 'up 600'],
      ...[`${deux} hold 500`, `${deux} up 550`],
    ]);
  });
}

test('the knob: seven clicks to the left', (t) => {
  const b = banc(t, 'RotaryButton');
  const tourner = (sens, fois) => {
    for (let i = 0; i < fois; i++) assert.equal(b.panneau().agir(sens, null), null);
  };
  const texte = () => {
    const { nom, valeur } = b.panneau().controles[0];
    return `${nom} : ${valeur}`;
  };
  const position = () => b.octets('RotaryButton1', 0);
  assert.deepEqual([position(), texte()], ['00000000', 'Position : 0 cran']);
  tourner('gauche', 7);
  assert.deepEqual([position(), texte()], ['f9ffffff', 'Position : −7 crans']);
  const tour = b.externes.lire('RotaryButton1', 0, 0x180);
  assert.equal(Buffer.from(tour).readUInt16LE(), 20, 'clicks per turn');
  assert.equal(b.externes.etat()[0].produit, null);
  // Kept, as a cursor: a program without jacdac, a new one, unplugged.
  b.lancer([]);
  b.lancer();
  assert.deepEqual([position(), texte()], ['f9ffffff', 'Position : −7 crans']);
  b.externes.enMarche(false);
  b.kit.brancher('RotaryButton1', false);
  tourner('droite', 8);
  b.kit.brancher('RotaryButton1', true);
  assert.deepEqual([position(), texte()], ['01000000', 'Position : 1 cran']);
  tourner('droite', 1);
  assert.deepEqual([position(), texte()], ['02000000', 'Position : 2 crans']);
  assert.deepEqual(b.dits(), []);
});

test('a module without a button, or that no program has named, is not pressed', (t) => {
  const b = banc(t, 'KeycapButton');
  b.lancer(['KeycapButton1', 'Slider1']);
  for (const cle of ['Slider1', 'KeycapButton2', 'A']) {
    assert.equal(b.kit.presser(cle, true), false, cle);
  }
});

// Each description is alone in its file, as an extension: the held button is written in both.
test('the held button is the same in the two descriptions', async () => {
  const [un, autre] = await Promise.all(
    ['bouton.mjs', 'rotatif.mjs'].map(async (nom) => {
      const texte = await readFile(new URL(nom, import.meta.url), 'utf8');
      return texte.match(/\/\/ --- A held button -+\n.*?\n\/\/ -+\n/s)?.[0];
    }),
  );
  assert.ok(un);
  assert.equal(autre, un);
});

for (const genre of ['KeycapButton', 'RotaryButton']) {
  test(`${genre}: an error in its timer stops it, as one in its other functions`, (t) => {
    const b = banc(t, genre);
    const erreurs = t.mock.method(console, 'error', () => {});
    b.presser(true);
    b.passer(500);
    assert.deepEqual(b.dits(), ['down', 'hold 500']);
    performance.now.mock.mockImplementationOnce(() => {
      throw new RangeError('no clock');
    });
    b.reveiller();
    assert.deepEqual(b.panneau().arret, {
      ...{ cause: 'erreur', detail: 'RangeError: no clock', ligne: null },
    });
    assert.equal(erreurs.mock.callCount(), 1);
    b.passer(3000);
    assert.deepEqual(b.dits(), [], 'its timer is over');
  });
}
