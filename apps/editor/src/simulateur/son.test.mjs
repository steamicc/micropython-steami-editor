// The sound of the buzzer with a fake AudioContext, which notes what is asked of it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DELAI_MS, audible, creerSon } from './son.mjs';

// The events of a parameter, as Web Audio keeps them: [{ t, valeur }].
class FauxParametre {
  evenements = [];
  value = 1;
  cancelScheduledValues(t) {
    this.evenements = this.evenements.filter((e) => e.t < t);
  }
  setValueAtTime(valeur, t) {
    this.evenements.push({ t, valeur });
  }
  setTargetAtTime(valeur, t) {
    this.evenements.push({ t, valeur });
  }
}

class FauxContexte extends EventTarget {
  #t = 0;
  bloc = 0; // how much the clock moves each time it is read
  get currentTime() {
    return (this.#t += this.bloc);
  }
  set currentTime(t) {
    this.#t = t;
  }
  destination = {};
  ferme = false;
  constructor(state) {
    super();
    this.state = state;
  }
  createOscillator() {
    this.oscillateur = {
      frequency: new FauxParametre(),
      connect: (noeud) => noeud,
      start: () => (this.demarre = true),
    };
    return this.oscillateur;
  }
  createGain() {
    this.gain = new FauxParametre();
    return { gain: this.gain, connect: (noeud) => noeud };
  }
  passer(state) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
  resume = async () => {};
  close = async () => {
    this.ferme = true;
  };
  // What is heard: [start in ms, hz (0: silence)], the changes only.
  get entendu() {
    const { evenements } = this.oscillateur.frequency;
    const suite = this.gain.evenements.map(({ t, valeur }) => [
      Math.round(1000 * t),
      valeur && evenements.findLast((e) => e.t <= t).valeur,
    ]);
    return suite.filter(([t, hz], i) => t !== suite[i + 1]?.[0] && hz !== (suite[i - 1]?.[1] ?? 0));
  }
}

// The page at 1000 ms, and the context, once there is one, at 0.
function banc({ etat = 'running', actif = true } = {}) {
  const contextes = [];
  const heure = { t: 1000 };
  const son = creerSon({
    creerContexte: () => contextes[contextes.push(new FauxContexte(etat)) - 1],
    horloge: () => heure.t,
  });
  if (actif) son.activer();
  return {
    son,
    contextes,
    get contexte() {
      return contextes.at(-1);
    },
    // retard: of the clock of the context, whose blocks come late.
    aller(t, retard = 0) {
      heure.t = 1000 + t;
      if (contextes.length) this.contexte.currentTime = (t - retard) / 1000;
    },
    // At t ms, a note [start, hz, length] or several.
    jouer(t, ...notes) {
      this.aller(t);
      son.jouer(
        notes.map(([debut, hz, duree = Infinity]) => {
          return { debut: 1000 + debut, hz, fin: 1000 + debut + duree };
        }),
      );
    },
  };
}

test('muted at first: no context before activer(), then one', () => {
  const b = banc({ actif: false });
  b.jouer(0, [0, 440, 100]);
  assert.equal(b.son.actif, false);
  assert.equal(b.contextes.length, 0);
  b.son.activer();
  b.son.activer();
  b.contexte.passer('running'); // some browsers tell it again
  assert.equal(b.contexte.gain.evenements.length, 3);
  assert.equal(b.son.actif, true);
  assert.equal(b.contextes.length, 1);
  assert.equal(b.contexte.oscillateur.type, 'square');
  assert.ok(b.contexte.demarre);
});

test('the delay is under 60 ms', () => assert.ok(DELAI_MS > 0 && DELAI_MS < 60));

test('notes keep their times, whenever the page reads them', () => {
  const b = banc();
  b.jouer(3, [0, 440, 20]);
  b.jouer(60, [25, 440, 20], [50, 880, 20]);
  assert.deepEqual(b.contexte.entendu, [
    [50, 440],
    [70, 0],
    [75, 440],
    [95, 0],
    [100, 880],
    [120, 0],
  ]);
});

test('a note replaces the end of the one before', () => {
  const b = banc();
  b.jouer(0, [0, 440, 500]);
  b.jouer(100, [100, 880]);
  b.jouer(200, [200, 0]);
  assert.deepEqual(b.contexte.entendu, [
    [50, 440],
    [150, 880],
    [250, 0],
  ]);
});

test('late notes are dropped; the one that still sounds is heard', () => {
  const b = banc();
  b.jouer(5000, [0, 440, 20], [50, 880, 20], [100, 660]);
  assert.deepEqual(b.contexte.entendu, [[5000, 660]]);
  b.jouer(9000, [6000, 0], [7000, 440, 20]);
  assert.equal(b.contexte.entendu.at(-1)[1], 0);
  assert.equal(b.contexte.entendu.length, 2);
});

test('the blocks of the context do not move the notes', () => {
  const b = banc();
  for (let t = 0; t < 1000; t += 100) {
    b.aller(t, (t / 100) % 7);
    b.son.jouer([{ debut: 1000 + t, hz: 440 + t, fin: Infinity }]);
  }
  for (const [i, [t]] of b.contexte.entendu.entries()) {
    assert.ok(Math.abs(t - (100 * i + DELAI_MS)) <= 1, `note ${i} at ${t}`);
  }
});

test('a clock that moves while a note is planned does not change its length', () => {
  const b = banc();
  b.contexte.bloc = 0.0116;
  b.jouer(0, [0, 440, 30]);
  const [[debut], [fin]] = b.contexte.entendu;
  assert.equal(fin - debut, 30);
});

test('a context that stopped a while plays the next note after the delay', () => {
  const b = banc();
  b.jouer(0, [0, 440, 20]);
  b.aller(10_000, 9000);
  b.son.jouer([{ debut: 11_000, hz: 880, fin: Infinity }]);
  assert.deepEqual(b.contexte.entendu.at(-1), [1000 + DELAI_MS, 880]);
});

test('what cannot be heard is silent', () => {
  assert.deepEqual([0, 19, 20, 20_000, 20_001].map(audible), [false, false, true, true, false]);
  const b = banc();
  b.jouer(0, [0, 440]);
  b.jouer(100, [100, 30_000]);
  assert.deepEqual(b.contexte.entendu, [
    [50, 440],
    [150, 0],
  ]);
});

test('turned on during a long note, it is heard; during a finished one, no', () => {
  for (const [duree, attendu] of [
    [Infinity, [[0, 440]]],
    [100, []],
  ]) {
    const b = banc({ actif: false });
    b.jouer(0, [0, 440, duree]);
    b.aller(2000);
    b.son.activer();
    assert.deepEqual(b.contexte.entendu, attendu);
  }
});

test('a context that starts later plays the note that sounds then', () => {
  const b = banc({ etat: 'suspended' });
  b.jouer(0, [0, 440, 20]);
  b.jouer(100, [100, 880]);
  b.contexte.passer('running');
  assert.deepEqual(b.contexte.entendu, [[100 + DELAI_MS, 880]]);
  // Suspended by the browser: nothing piles up.
  b.contexte.passer('suspended');
  b.jouer(200, [200, 660, 20]);
  b.jouer(5000, [300, 550]);
  b.contexte.passer('running');
  assert.deepEqual(b.contexte.entendu.at(-1), [5000, 550]);
});

test('muting and stopping are silent at once, planned notes too', () => {
  for (const geste of ['couper', 'arreter']) {
    const b = banc();
    b.jouer(0, [0, 440, 500]);
    b.jouer(100, [90, 880, 500]);
    const { contexte } = b;
    b.son[geste]();
    assert.deepEqual(contexte.entendu, [
      [50, 440],
      [100, 0],
    ]);
    assert.equal(contexte.ferme, geste === 'couper');
    assert.equal(b.son.actif, geste === 'arreter');
    // Muted during the note, then heard again; stopped, it is over.
    b.son.couper();
    b.son.activer();
    assert.equal(b.contextes.length, 2);
    assert.equal(b.contexte.oscillateur.frequency.evenements.length, geste === 'couper' ? 1 : 0);
  }
});
