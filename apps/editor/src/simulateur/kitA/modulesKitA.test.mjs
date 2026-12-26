// The modules of kit A that the page describes: what a program finds when it starts, and what stays
// from one program to the next.
import assert from 'node:assert/strict';
import test from 'node:test';
import { creerMemoire } from '../memoire.mjs';
import { creerModulesExternes } from '../modulesExternes.mjs';
import { EMPLACEMENTS } from '../puces/jacdac.mjs';
import { DESCRIPTIONS, creerModulesKitA, enOrdre } from './modulesKitA.mjs';

const POSITION = 0x101;
// The other kinds are for the engine, whoever answers for them in the page.
const SEUL = { descriptions: { Slider: DESCRIPTIONS.Slider } };

function banc(options = {}) {
  let changements = 0;
  const memoire = creerMemoire();
  const externes = creerModulesExternes({ memoire });
  const kit = creerModulesKitA({
    ...{ externes, surChangement: () => (changements += 1) },
    ...options,
  });
  const panneau = (cle) => kit.liste.find((m) => m.cle === cle).panneau;
  return {
    ...{ externes, kit, panneau },
    get changements() {
      return changements;
    },
    // Something starts, as simulateur.mjs does it: gives the state that the engine gets.
    lancer(cles, neuf = true) {
      externes.enMarche(false);
      const reste = kit.accorder(cles, { neuf });
      const etat = externes.etat();
      externes.enMarche(true);
      return { reste, etat };
    },
    regler: (cle, v) => assert.equal(panneau(cle).agir('position', v), null),
    curseur: (cle) => panneau(cle).controles[0].valeur,
    // What the program reads there.
    octets: (cle) => Buffer.from(externes.lire(cle, 0, POSITION)).toString('hex'),
  };
}
const octetsDans = (etat, cle) => {
  const { branche, services } = etat.find((m) => m.cle === cle);
  return [branche, Buffer.from(services[0].registres[0][1]).toString('hex')];
};

test('the slider: its bytes at each position', () => {
  const b = banc();
  b.lancer(['Slider1']);
  b.externes.enMarche(false);
  assert.equal(b.octets('Slider1'), '0000');
  for (const [position, attendus] of [
    [40, '0066'],
    [60, '0099'],
    [100, '00ff'],
    [0, '0000'],
  ]) {
    b.regler('Slider1', position);
    assert.equal(b.octets('Slider1'), attendus, `${position}`);
  }
  for (let v = 0; v <= 100; v++) {
    b.regler('Slider1', v);
    const lus = b.externes.lire('Slider1', 0, POSITION);
    assert.equal(lus[0] + 256 * lus[1], Math.round((v / 100) * 255) * 256, `${v}`);
  }
  const [{ produit, services }] = b.externes.etat();
  assert.equal(produit, 1054684252);
  assert.deepEqual(
    services.map(({ classe, registres }) => [classe, registres.map(([n, , e]) => [n, e])]),
    [[0x1f274746, [[POSITION, false]]]],
  );
});

test('a new program: started afresh, its cursor and its register at 60', () => {
  const b = banc();
  b.lancer(['Slider1']);
  b.regler('Slider1', 60);
  const [{ version }] = b.externes.etat();
  const { reste, etat } = b.lancer(['Slider1']);
  assert.deepEqual(reste, []);
  assert.deepEqual(octetsDans(etat, 'Slider1'), [true, '0099']);
  assert.ok(etat[0].version > version, 'powered again');
});

test('unplugged by the pupil: so at each program that names it, until they plug it', () => {
  const b = banc();
  b.lancer(['Slider1', 'Slider2']);
  b.kit.brancher('Slider1', false);
  b.regler('Slider1', 40); // moved meanwhile
  const branches = () => b.kit.liste.map(({ branche }) => branche);
  for (let i = 0; i < 2; i++) {
    const { etat } = b.lancer(['Slider1', 'Slider2']);
    assert.deepEqual(
      [octetsDans(etat, 'Slider1')[0], octetsDans(etat, 'Slider2')[0]],
      [false, true],
    );
    assert.deepEqual(branches(), [false, true]);
  }
  b.externes.enMarche(false);
  b.kit.brancher('Slider1', true);
  assert.equal(b.octets('Slider1'), '0066', 'where its cursor is');
  b.lancer(['Slider1', 'Slider2']);
  assert.deepEqual(branches(), [true, true]);
  // Unplugged, then a program that does not name it: it comes back plugged.
  b.kit.brancher('Slider1', false);
  b.lancer(['Slider2']);
  const { etat } = b.lancer(['Slider1', 'Slider2']);
  assert.deepEqual(octetsDans(etat, 'Slider1'), [true, '0066']);
  assert.deepEqual(branches(), [true, true]);
});

test('a line of the console: nothing moves', () => {
  const b = banc(SEUL);
  // Before any program.
  assert.deepEqual(b.lancer(['KeycapButton1', 'Slider1'], false), {
    reste: ['KeycapButton1'],
    etat: [],
  });
  const { etat: avant } = b.lancer(['Slider1', 'Slider2']);
  b.kit.brancher('Slider2', false);
  b.regler('Slider1', 60);
  const { liste } = b.kit;
  const { reste, etat } = b.lancer(['KeycapButton1', 'Slider1', 'Slider2'], false);
  assert.deepEqual(reste, ['KeycapButton1']);
  assert.deepEqual(octetsDans(etat, 'Slider1'), [true, '0099']);
  assert.equal(octetsDans(etat, 'Slider2')[0], false);
  assert.deepEqual(
    etat.map((m) => m.version),
    avant.map((m) => m.version),
  );
  assert.equal(b.kit.liste, liste);
});

test('a program without jacdac in between: the cursor is still at 60', () => {
  const b = banc();
  b.lancer(['Slider1']);
  b.regler('Slider1', 60);
  const { etat } = b.lancer([]);
  assert.equal(octetsDans(etat, 'Slider1')[0], false);
  assert.deepEqual(b.kit.liste, []);
  const { etat: retour } = b.lancer(['Slider1']);
  assert.deepEqual(octetsDans(retour, 'Slider1'), [true, '0099']);
  assert.equal(b.curseur('Slider1'), 60);
});

test('two sliders: each its cursor, their numbers', () => {
  const b = banc(SEUL);
  const { reste } = b.lancer(['KeycapButton1', 'Slider1', 'Slider2', 'RgbRing1']);
  assert.deepEqual(reste, ['KeycapButton1', 'RgbRing1'], 'those of the engine');
  b.externes.enMarche(false);
  b.regler('Slider1', 40);
  b.regler('Slider2', 60);
  assert.deepEqual([b.octets('Slider1'), b.octets('Slider2')], ['0066', '0099']);
  const vus = () =>
    b.kit.liste
      .filter(({ genre }) => genre === 'Slider')
      .map(({ cle, genre, nom }) => [cle, genre, nom]);
  assert.deepEqual(vus(), [
    ['Slider1', 'Slider', 'Slider 1'],
    ['Slider2', 'Slider', 'Slider 2'],
  ]);
  b.lancer(['Slider1']);
  assert.deepEqual(vus(), [['Slider1', 'Slider', 'Slider']]);
  assert.deepEqual(
    ['Slider', 'KeycapButton', 'toString'].map((genre) => b.kit.connait(genre)),
    [true, false, false],
  );
});

test('the list: the same as long as nothing changes, its row stays until the next run', () => {
  const b = banc();
  assert.equal(b.kit.liste, b.kit.liste);
  b.lancer(['Slider1']);
  const { liste } = b.kit;
  const changements = b.changements;
  assert.equal(b.panneau('Slider1').agir('position', 101), 'bornes');
  b.kit.brancher('Slider2', false);
  b.externes.enMarche(false);
  assert.equal(b.kit.liste, liste);
  assert.equal(b.changements, changements);
  b.regler('Slider1', 60);
  assert.notEqual(b.kit.liste, liste);
  assert.equal(b.changements, changements + 1);
  b.kit.brancher('Slider1', false);
  assert.deepEqual(
    b.kit.liste.map(({ cle, branche, identifie }) => [cle, branche, identifie]),
    [['Slider1', false, false]],
  );
  b.kit.brancher('Slider1', true);
  assert.equal(b.kit.liste[0].branche, true);
  assert.equal(b.octets('Slider1'), '0099', 'plugged again: where its cursor is');
});

test('the list may be read at each change, while a program starts', () => {
  const lues = [];
  let kit = null;
  const lire = () => kit && lues.push(kit.liste.map(({ cle }) => cle).join());
  const externes = creerModulesExternes({ memoire: creerMemoire(), surChangement: lire });
  kit = creerModulesKitA({ externes, surChangement: lire });
  kit.accorder(['Slider1', 'Slider2'], { neuf: true });
  assert.equal(lues.at(-1), 'Slider1,Slider2');
  kit.accorder(['Slider2'], { neuf: true });
  assert.equal(lues.at(-1), 'Slider2');
});

test('each description says what it is, and gives a module to its places', () => {
  for (const [genre, { nom, branchements, utile, demarrer }] of Object.entries(DESCRIPTIONS)) {
    assert.equal(typeof demarrer, 'function', nom);
    assert.deepEqual(branchements, ['jacdac']);
    assert.deepEqual(utile, { classes: [genre], parObjet: true });
    const b = banc();
    b.lancer([1, 2].map((n) => `${genre}${n}`));
    assert.deepEqual(
      b.kit.liste.map(({ panneau }) => panneau.arret),
      [null, null],
    );
  }
});

test('every place of kit A has its description', () => {
  const genres = Object.keys(DESCRIPTIONS);
  assert.equal(genres.length, 6);
  assert.deepEqual(
    EMPLACEMENTS.map(({ cle }) => cle),
    genres.flatMap((genre) => [`${genre}1`, `${genre}2`]),
  );
  const b = banc();
  const cles = EMPLACEMENTS.map(({ cle }) => cle);
  const { reste, etat } = b.lancer(cles);
  assert.deepEqual(reste, []);
  assert.deepEqual(
    etat.map(({ cle, branche }) => [cle, branche]),
    cles.map((cle) => [cle, true]),
  );
});

test('set by the key of the module, as the others', () => {
  const b = banc();
  b.kit.regler('Slider1', 60); // not there yet: nothing to set
  assert.equal(b.kit.reglage('Slider1'), undefined);
  b.lancer(['Slider1', 'Slider2']);
  b.kit.regler('Slider2', 60);
  assert.deepEqual([b.kit.reglage('Slider1'), b.kit.reglage('Slider2')], [0, 60]);
  assert.equal(b.curseur('Slider2'), 60);
});

test('after an error, a new program plays the description again: cursor and register at 0', (t) => {
  t.mock.method(console, 'error', () => {});
  const { Slider } = DESCRIPTIONS;
  let casse = false;
  const b = banc({
    descriptions: {
      Slider: {
        ...Slider,
        demarrer({ jacdac, panneau }) {
          const decrire = ([curseur]) =>
            panneau.decrire([
              {
                ...curseur,
                action(v) {
                  curseur.action(v);
                  if (casse) throw new Error('oh');
                },
              },
            ]);
          Slider.demarrer({ jacdac, panneau: { ...panneau, decrire } });
        },
      },
    },
  });
  b.lancer(['Slider1']);
  casse = true;
  b.kit.regler('Slider1', 60);
  casse = false;
  const { panneau } = b.kit.liste[0];
  assert.equal(panneau.arret.detail, 'Error: oh');
  b.kit.regler('Slider1', 40);
  assert.equal(b.kit.reglage('Slider1'), 60, 'stopped');
  b.lancer(['Slider1'], false);
  assert.equal(b.kit.liste[0].panneau, panneau, 'a line of the console: nothing moves');
  const { etat } = b.lancer(['Slider1']);
  assert.deepEqual(octetsDans(etat, 'Slider1'), [true, '0000']);
  assert.equal(etat.length, 1);
  assert.equal(b.kit.liste[0].panneau.arret, null);
  assert.equal(b.kit.reglage('Slider1'), 0);
  b.kit.regler('Slider1', 40);
  assert.equal(b.octets('Slider1'), '0066');
});

test('with those of the engine: the order of the kit', () => {
  const cles = ['RgbRing1', 'KeycapButton2', 'Slider2', 'Slider1'].map((cle) => ({ cle }));
  assert.deepEqual(
    enOrdre(cles).map(({ cle }) => cle),
    ['KeycapButton2', 'Slider1', 'Slider2', 'RgbRing1'],
  );
});

test('the light: 50 % at first', () => {
  const b = banc();
  const { etat } = b.lancer(['LightSensor1']);
  assert.deepEqual(octetsDans(etat, 'LightSensor1'), [true, '0080']);
  assert.equal(b.kit.reglage('LightSensor1'), 50);
  b.externes.enMarche(false);
  for (const [lumiere, attendus] of [
    [25, '0040'],
    [100, 'ffff'],
    [0, '0000'],
  ]) {
    b.kit.regler('LightSensor1', lumiere);
    assert.equal(b.octets('LightSensor1'), attendus, `${lumiere}`);
  }
  for (let v = 0; v <= 100; v++) {
    b.kit.regler('LightSensor1', v);
    const lus = b.externes.lire('LightSensor1', 0, POSITION);
    assert.equal(lus[0] + 256 * lus[1], Math.round((v / 100) * 65535), `${v}`);
  }
  const [{ produit, services }] = b.externes.etat();
  assert.equal(produit, 1017391393);
  assert.deepEqual(
    services.map(({ classe, registres }) => [classe, registres.map(([n, , e]) => [n, e])]),
    [[0x17dc9a1c, [[POSITION, false]]]],
  );
  // Then where the pupil has left it, plugged again or for a new program.
  b.kit.regler('LightSensor1', 25);
  b.kit.brancher('LightSensor1', false);
  b.kit.brancher('LightSensor1', true);
  assert.equal(b.octets('LightSensor1'), '0040');
  assert.deepEqual(octetsDans(b.lancer(['LightSensor1']).etat, 'LightSensor1'), [true, '0040']);
});

// The events of the modules from now on, taken away once read: ['active', 'inactive'...].
function evenements(t, { externes }) {
  const { mock } = t.mock.method(externes, 'evenement');
  return () => {
    const dits = mock.calls.map(({ arguments: [, service, code, octets] }) => {
      assert.deepEqual([service, octets.length], [0, 0]);
      return { 1: 'active', 2: 'inactive' }[code];
    });
    mock.resetCalls();
    return dits;
  };
}

test('the magnet: negative, its events at the threshold', (t) => {
  const b = banc();
  const dits = evenements(t, b);
  const { etat } = b.lancer(['MagnetSensor1']);
  assert.deepEqual(octetsDans(etat, 'MagnetSensor1'), [true, '0000']);
  assert.equal(b.kit.reglage('MagnetSensor1'), 0);
  const lue = () => Buffer.from(b.octets('MagnetSensor1'), 'hex').readInt16LE();
  for (let v = 0; v <= 100; v++) {
    b.kit.regler('MagnetSensor1', v);
    assert.equal(lue(), 0 - Math.round((v / 100) * 32767), `${v}`);
    assert.deepEqual(dits(), v === 19 ? ['active'] : [], `${v}`);
  }
  b.kit.regler('MagnetSensor1', 50);
  assert.equal(b.octets('MagnetSensor1'), '00c0');
  b.kit.regler('MagnetSensor1', 19);
  assert.deepEqual(dits(), []);
  b.kit.regler('MagnetSensor1', 18);
  b.kit.regler('MagnetSensor1', 0);
  assert.deepEqual(dits(), ['inactive']);
  const [{ produit, services }] = b.externes.etat();
  assert.equal(produit, 1018441315);
  assert.deepEqual(
    services.map(({ classe, registres }) => [classe, registres.map(([n, , e]) => [n, e])]),
    [[0x12fe180f, [[POSITION, false]]]],
  );
});

test('a magnet already there: plugged again, it says active again', (t) => {
  const b = banc();
  const dits = evenements(t, b);
  b.lancer(['MagnetSensor1']);
  b.kit.regler('MagnetSensor1', 50);
  assert.deepEqual(dits(), ['active']);
  const { etat } = b.lancer(['MagnetSensor1']);
  assert.deepEqual(octetsDans(etat, 'MagnetSensor1'), [true, '00c0']);
  dits();
  b.kit.brancher('MagnetSensor1', false);
  b.kit.brancher('MagnetSensor1', true);
  assert.deepEqual(dits(), ['active']);
  // Taken away while it is unplugged.
  b.kit.brancher('MagnetSensor1', false);
  b.kit.regler('MagnetSensor1', 0);
  dits();
  b.kit.brancher('MagnetSensor1', true);
  assert.deepEqual([dits(), b.octets('MagnetSensor1')], [[], '0000']);
});

const [PIXELS, LUMINOSITE, PUISSANCE, NOMBRE] = [0x02, 0x01, 0x07, 0x182];
const ROUGE = Array(8).fill([255, 0, 0]).flat();
const ETEINT = Array(24).fill(0);

// A program writes a register of the ring, as the engine tells it.
const ecrire = (b, code, octets, cle = 'RgbRing1') =>
  b.externes.recevoir({
    ...{ cle, service: 0, genre: 'registre', code },
    ...{ octets: Uint8Array.from(octets), duProgramme: true },
  });
// What its row shows: its bytes, and its brightness in %.
function anneau(b, cle = 'RgbRing1') {
  const [{ type, forme, nombre, valeur, luminosite }] = b.panneau(cle).controles;
  assert.deepEqual([type, forme, nombre], ['leds', 'anneau', 8]);
  return [[...valeur], Math.round(100 * luminosite)];
}
const lue = (b, code, cle = 'RgbRing1') =>
  Buffer.from(b.externes.lire(cle, 0, code)).toString('hex');

test('the ring: its first values', () => {
  const b = banc();
  const { reste, etat } = b.lancer(['RgbRing1']);
  assert.deepEqual(reste, []);
  const [{ produit, services }] = etat;
  assert.equal(produit, null, 'it does not say its product');
  assert.equal(services.length, 1);
  assert.equal(services[0].classe, 0x1609d4f0);
  assert.deepEqual(
    services[0].registres.map(([n, octets, e]) => [n, Buffer.from(octets).toString('hex'), e]),
    [
      [PIXELS, '00'.repeat(24), true],
      [LUMINOSITE, '64', true],
      [PUISSANCE, '4b00', true],
      [NOMBRE, '0800', false],
    ],
  );
  assert.deepEqual(anneau(b), [ETEINT, 39]);
});

test('red, then another program: dark when it starts', () => {
  const b = banc();
  b.lancer(['RgbRing1', 'RgbRing2']);
  ecrire(b, LUMINOSITE, [255]);
  ecrire(b, PIXELS, ROUGE);
  assert.deepEqual(anneau(b), [ROUGE, 100]);
  assert.deepEqual(anneau(b, 'RgbRing2'), [ETEINT, 39], 'the other ring');
  // The program is over: it still shows, for a line of the console too.
  b.externes.enMarche(false);
  b.lancer(['RgbRing1', 'RgbRing2'], false);
  assert.deepEqual(anneau(b), [ROUGE, 100]);
  const { etat } = b.lancer(['RgbRing1', 'RgbRing2']);
  assert.deepEqual(anneau(b), [ETEINT, 39]);
  assert.deepEqual([...etat[0].services[0].registres[0][1]], ETEINT);
});

test('the ring unplugged: dark, and plugged again with its first values', () => {
  const b = banc();
  b.lancer(['RgbRing1']);
  b.externes.enMarche(false);
  ecrire(b, LUMINOSITE, [255]);
  ecrire(b, PIXELS, ROUGE);
  b.kit.brancher('RgbRing1', false);
  assert.deepEqual(anneau(b), [ETEINT, 0]);
  b.kit.brancher('RgbRing1', true);
  assert.deepEqual(anneau(b), [ETEINT, 39]);
  assert.deepEqual([lue(b, PIXELS), lue(b, LUMINOSITE)], ['00'.repeat(24), '64']);
});

test('what a program writes itself: 3 bytes stay 3; an empty brightness: 0 %', () => {
  const b = banc();
  b.lancer(['RgbRing1']);
  ecrire(b, PIXELS, ROUGE);
  ecrire(b, PIXELS, [0, 255, 0]);
  assert.equal(lue(b, PIXELS), '00ff00');
  assert.deepEqual(anneau(b), [[0, 255, 0], 39]);
  ecrire(b, LUMINOSITE, []);
  assert.equal(lue(b, LUMINOSITE), '');
  assert.deepEqual(anneau(b), [[0, 255, 0], 0]);
});
