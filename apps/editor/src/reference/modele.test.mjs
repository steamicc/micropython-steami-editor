import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from './fausseApi.mjs';
import { chercher, membres, modules, signature } from './modele.mjs';

const api = fausseApi();
const trouver = (liste, nom) => liste.find((m) => m.nom === nom);
const noms = (resultats) => resultats.map((r) => `${r.fiche.classe}.${r.fonction.nom}`);

test('signature writes a call as in the documentation of Python', () => {
  assert.equal(signature('is_near', [['threshold_mm', '100']]), 'is_near(threshold_mm=100)');
  assert.equal(signature('read', []), 'read()');
  assert.equal(
    signature('text', [
      ['text', null],
      ['at', "'CENTER'"],
    ]),
    "text(text, at='CENTER')",
  );
});

test('signature shows an unknown or private default as "…"', () => {
  assert.equal(
    signature('log', [
      ['x', null],
      ['base', '...'],
    ]),
    'log(x, base=…)',
  );
  assert.equal(signature('set_interval', [['ms', '_INTERVAL_MS']]), 'set_interval(ms=…)');
});

test('signature shows where the parameters given by name only start', () => {
  const couleur = ['color', 'DARK', true];
  assert.equal(signature('subtitle', [['*lines', null], couleur]), 'subtitle(*lines, color=DARK)');
  assert.equal(signature('f', [['a', null], couleur, ['b', null, true]]), 'f(a, *, color=DARK, b)');
});

test('membres gives the whole module, with the kind of each name', () => {
  const tout = membres(api, 'steami', null);
  const genres = Object.fromEntries(tout.map((m) => [m.nom, m.genre]));
  assert.deepEqual(genres, {
    Distance: 'classe',
    Led: 'classe',
    Pad: 'classe',
    Screen: 'classe',
    Steami: 'objet',
    tone: 'fonction',
    PAD_P24: 'constante',
  });
  assert.equal(trouver(tout, 'Pad').appel, 'Pad(pad)');
  assert.equal(trouver(tout, 'Steami').appel, 'Steami');
  assert.match(trouver(tout, 'Led').phrase, /LED/);
  assert.match(trouver(tout, 'tone').phrase, /fréquence/);
  assert.equal(trouver(tout, 'PAD_P24').phrase, null);
});

test('membres gives the whole class, with the French sentence when there is one', () => {
  const led = membres(api, 'steami', 'Led');
  assert.deepEqual(
    led.map((m) => [m.nom, m.appel, m.genre]),
    [
      ['on', 'on(color)', 'methode'],
      ['off', 'off(color=None)', 'methode'],
      ['RED', 'RED', 'constante'],
      ['GREEN', 'GREEN', 'constante'],
      ['BLUE', 'BLUE', 'constante'],
    ],
  );
  assert.match(led[0].phrase, /^Allume/);
  const distance = membres(api, 'steami', 'Distance');
  assert.match(trouver(distance, 'begin').phrase, /^Démarre/);
  assert.equal(trouver(distance, 'set_mode').phrase, null);
  assert.equal(trouver(membres(api, 'steami', 'Screen'), 'width').genre, 'propriete');
});

test('membres describes the parameters, for the help and the check', () => {
  const [ligne, couleur] = trouver(membres(api, 'steami', 'Screen'), 'subtitle').parametres;
  assert.deepEqual(ligne, {
    nom: 'lines',
    texte: '*lines',
    obligatoire: false,
    nomme: false,
    multiple: true,
  });
  assert.deepEqual(couleur, {
    nom: 'color',
    texte: 'color=DARK',
    obligatoire: false,
    nomme: true,
    multiple: false,
  });
});

test('the common sentences are not given to the shared object, nor to another module', () => {
  assert.equal(trouver(membres(api, 'steami', 'Steami'), 'begin').phrase, null);
  const autre = fausseApi();
  autre.modules.random.classes = { X: { init: [], methodes: { begin: [] } } };
  assert.equal(membres(autre, 'random', 'X')[0].phrase, null);
});

test('an unknown module or class has no members', () => {
  for (const [module, classe] of [
    ['inconnu', null],
    ['steami', 'Inconnue'],
    ['constructor', null],
    ['steami', 'constructor'],
  ]) {
    assert.deepEqual(membres(api, module, classe), []);
  }
  assert.deepEqual(modules(api), ['steami', 'steami_screen', 'random']);
});

test('chercher finds a function by what it does', () => {
  assert.ok(noms(chercher('allume')).includes('Led.on'));
  assert.ok(noms(chercher('nord')).includes('Compass.heading'));
});

test('chercher ignores case, accents and the shape of the apostrophe', () => {
  const attendu = noms(chercher('température'));
  assert.ok(attendu.includes('Temperature.read'));
  assert.deepEqual(noms(chercher('  TEMPERATURE ')), attendu);
  assert.deepEqual(noms(chercher("l'écran")), noms(chercher('l’ecran')));
  assert.ok(chercher("l'écran").length > 0);
});

test('chercher wants every word, and takes a name as it is typed', () => {
  assert.ok(noms(chercher('led.on')).includes('Led.on'));
  assert.ok(noms(chercher('is_near()')).includes('Proximity.is_near'));
  assert.ok(noms(chercher('boutons appui')).every((n) => n.startsWith('Buttons.')));
  assert.deepEqual(chercher('allume xyzzy'), []);
  assert.deepEqual(chercher('  '), []);
});

test('chercher puts what only the sentence of the card matches last', () => {
  const fonction = (nom, phrase) => ({ nom, phrase, extrait: '' });
  const fiches = [
    { id: 'a', nom: 'A', classe: 'A', phrase: 'Parle de lune.', fonctions: [fonction('f', 'Un.')] },
    { id: 'b', nom: 'B', classe: 'B', phrase: 'Autre.', fonctions: [fonction('g', 'La lune.')] },
  ];
  assert.deepEqual(noms(chercher('lune', fiches)), ['B.g', 'A.f']);
});
