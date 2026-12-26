// The modules of kit A that the page describes: what a program finds when it starts, and what stays
// from one program to the next.
import assert from 'node:assert/strict';
import test from 'node:test';
import { creerMemoire } from '../memoire.mjs';
import { creerModulesExternes } from '../modulesExternes.mjs';
import { DESCRIPTIONS, creerModulesKitA, enOrdre } from './modulesKitA.mjs';

const POSITION = 0x101;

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

test('a new program: plugged, its cursor and its register at 60', () => {
  const b = banc();
  b.lancer(['Slider1']);
  b.regler('Slider1', 60);
  const [{ version }] = b.externes.etat();
  let { reste, etat } = b.lancer(['Slider1']);
  assert.deepEqual(reste, []);
  assert.deepEqual(octetsDans(etat, 'Slider1'), [true, '0099']);
  assert.ok(etat[0].version > version, 'powered again');
  // Left unplugged by the pupil, who moved it meanwhile.
  b.kit.brancher('Slider1', false);
  b.regler('Slider1', 40);
  assert.equal(b.kit.liste[0].branche, false);
  ({ etat } = b.lancer(['Slider1']));
  assert.deepEqual(octetsDans(etat, 'Slider1'), [true, '0066']);
  assert.deepEqual([b.curseur('Slider1'), b.kit.liste[0].branche], [40, true]);
});

test('a line of the console: nothing moves', () => {
  const b = banc();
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
  const b = banc();
  const { reste } = b.lancer(['KeycapButton1', 'Slider1', 'Slider2', 'RgbRing1']);
  assert.deepEqual(reste, ['KeycapButton1', 'RgbRing1'], 'those of the engine');
  b.externes.enMarche(false);
  b.regler('Slider1', 40);
  b.regler('Slider2', 60);
  assert.deepEqual([b.octets('Slider1'), b.octets('Slider2')], ['0066', '0099']);
  const vus = () => b.kit.liste.map(({ cle, genre, nom }) => [cle, genre, nom]);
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
