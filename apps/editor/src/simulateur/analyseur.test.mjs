// The logic analyser of the simulator, with a clock and timers moved by the test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { creerAnalyseur } from './analyseur.mjs';

const REGLAGES = {
  broches: ['P5', 'P11'],
  frequence: 1000,
  echantillons: 2000,
  declenchement: null,
};

function banc() {
  let t = 5000.4;
  let attente = null;
  const analyseur = creerAnalyseur({
    horloge: () => t,
    minuteur(fn, ms) {
      const moi = { fn, a: t + ms };
      attente = moi;
      return () => {
        if (attente === moi) attente = null;
      };
    },
  });
  return {
    analyseur,
    avancer(ms) {
      const but = t + ms;
      while (attente && attente.a <= but) {
        const { fn, a } = attente;
        t = a;
        attente = null;
        fn();
      }
      t = but;
    },
    // The page was busy: the clock moves, the timers are late.
    retarder(ms) {
      t += ms;
    },
    get attend() {
      return attente !== null;
    },
  };
}

test('at rest the buttons are at 1; a press is a 0, at the time when it happened', () => {
  const b = banc();
  b.analyseur.capturer(REGLAGES);
  assert.equal(b.analyseur.etat.enCours, true);
  b.avancer(500);
  b.analyseur.changer('A', true);
  b.avancer(300);
  b.analyseur.changer('B', true);
  b.avancer(200);
  b.analyseur.changer('A', false);
  b.avancer(1000);
  const { capture, enCours, erreur } = b.analyseur.etat;
  assert.equal(enCours, false);
  assert.equal(erreur, null);
  const { echantillons, ...reste } = capture;
  assert.deepEqual(reste, {
    broches: ['P5', 'P11'],
    frequence: 1000,
    front: 0,
    declenchement: null,
  });
  assert.equal(echantillons.length, 2000);
  const a = (i) => echantillons[i];
  assert.deepEqual([a(0), a(499), a(500), a(799), a(800), a(999)], [3, 3, 2, 2, 0, 0]);
  assert.deepEqual([a(1000), a(1999)], [1, 1]);
});

test('the bits follow the order of the pins; a button already held starts at 0', () => {
  const b = banc();
  b.analyseur.changer('B', true);
  b.analyseur.capturer({ ...REGLAGES, broches: ['P11'] });
  b.avancer(100);
  b.analyseur.changer('A', true); // not observed
  b.analyseur.changer('B', false);
  b.avancer(1900);
  const { echantillons } = b.analyseur.etat.capture;
  assert.deepEqual([echantillons[0], echantillons[99], echantillons[100]], [0, 0, 1]);
});

test('a trigger: the pin reaches the level at 0 ms, after a tenth of the samples', () => {
  const b = banc();
  const declenchement = { broche: 'P5', niveau: 0 };
  b.analyseur.capturer({ ...REGLAGES, declenchement });
  b.avancer(4000);
  b.analyseur.changer('B', true); // another pin
  b.avancer(1000);
  b.analyseur.changer('A', true);
  b.avancer(150);
  b.analyseur.changer('A', false);
  b.avancer(1850);
  const { capture } = b.analyseur.etat;
  assert.deepEqual(capture.declenchement, declenchement);
  const e = capture.echantillons;
  assert.equal(capture.front, 200);
  assert.deepEqual([e[0], e[199], e[200], e[349], e[350], e[1999]], [1, 1, 0, 0, 1, 1]);
});

test('an edge that comes early keeps what there was before it, other pins included', () => {
  const b = banc();
  b.analyseur.capturer({ ...REGLAGES, declenchement: { broche: 'P5', niveau: 0 } });
  b.avancer(20);
  b.analyseur.changer('B', true);
  b.avancer(30);
  b.analyseur.changer('A', true);
  b.avancer(1949);
  assert.equal(b.analyseur.etat.enCours, true);
  b.avancer(1);
  const { front, echantillons: e } = b.analyseur.etat.capture;
  assert.equal(front, 50);
  assert.deepEqual([e[0], e[19], e[20], e[49], e[50], e[1999]], [3, 3, 1, 1, 0, 0]);
});

test('a button already held is not an edge: it has to be released first', () => {
  const b = banc();
  b.analyseur.changer('A', true);
  b.analyseur.capturer({ ...REGLAGES, declenchement: { broche: 'P5', niveau: 0 } });
  b.avancer(1000);
  b.analyseur.changer('A', false);
  b.avancer(5000);
  assert.equal(b.analyseur.etat.enCours, true);
  b.analyseur.changer('A', true);
  b.avancer(2000);
  const { front, echantillons } = b.analyseur.etat.capture;
  assert.deepEqual([echantillons[front - 1] & 1, echantillons[front] & 1], [1, 0]);
});

test('no edge in 10 s: an error, and the last good capture stays', () => {
  const b = banc();
  b.analyseur.capturer(REGLAGES);
  b.avancer(2000);
  const { capture } = b.analyseur.etat;
  b.analyseur.capturer({ ...REGLAGES, declenchement: { broche: 'P11', niveau: 0 } });
  assert.equal(b.analyseur.etat.capture, capture);
  b.avancer(9999);
  assert.equal(b.analyseur.etat.enCours, true);
  b.avancer(1);
  assert.deepEqual(b.analyseur.etat, {
    capture,
    enCours: false,
    ancienne: true,
    erreur: TEXTES.analyseurSimuleAucunFront('P11', 10),
  });
  b.analyseur.capturer(REGLAGES);
  assert.equal(b.analyseur.etat.erreur, null);
});

test('annuler: nothing more happens, and the last good capture stays', () => {
  const b = banc();
  b.analyseur.annuler(); // nothing to cancel
  b.analyseur.capturer(REGLAGES);
  b.avancer(2000);
  const { capture } = b.analyseur.etat;
  b.analyseur.capturer(REGLAGES);
  b.analyseur.annuler();
  assert.equal(b.attend, false);
  assert.deepEqual(b.analyseur.etat, { capture, enCours: false, ancienne: true, erreur: null });
});

test('a late timer changes nothing to the samples', () => {
  const b = banc();
  b.analyseur.capturer(REGLAGES);
  b.retarder(3000);
  b.analyseur.changer('A', true); // after the end of the capture
  b.avancer(0);
  assert.ok(b.analyseur.etat.capture.echantillons.every((e) => e === 3));
});

test('a press once the 10 s are over does not start a capture', () => {
  const b = banc();
  b.analyseur.capturer({ ...REGLAGES, declenchement: { broche: 'P5', niveau: 0 } });
  b.retarder(10001);
  b.analyseur.changer('A', true);
  b.avancer(0);
  assert.equal(b.analyseur.etat.enCours, false);
  assert.notEqual(b.analyseur.etat.erreur, null);
});

test('a second capturer while one runs changes nothing', () => {
  const b = banc();
  b.analyseur.capturer(REGLAGES);
  b.avancer(1000);
  b.analyseur.capturer({ ...REGLAGES, broches: ['P5'] });
  b.avancer(1000);
  assert.deepEqual(b.analyseur.etat.capture.broches, ['P5', 'P11']);
});
