import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from './fausseApi.mjs';
import {
  apiSans,
  apiValide,
  chercher,
  fichePour,
  membres,
  modules,
  morceaux,
  signature,
} from './modele.mjs';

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

test('rang puts the cards first, and what every class has last', () => {
  const rang = (classe, nom) => trouver(membres(api, 'steami', classe), nom).rang;
  assert.equal(rang('Distance', 'read'), 0);
  assert.equal(rang('Screen', 'width'), 1);
  assert.equal(rang('Distance', 'set_mode'), 2);
  assert.equal(rang('Distance', 'begin'), 3);
  assert.equal(rang('Steami', 'begin'), 2);
});

test('rang puts the chips of the shared object last, those of the old boards at the end', () => {
  const a = fausseApi();
  const noms = ['apds9960', 'bme280', 'imp34dt05', 'wsen_hids', 'is_v1c', 'i2c'];
  a.modules.steami.instances.Steami.methodes = Object.fromEntries(noms.map((n) => [n, []]));
  a.modules.bme280 = { ...a.modules.random, source: 'lib' };
  const rangs = membres(a, 'steami', 'Steami').map((m) => [m.nom, m.rang]);
  assert.deepEqual(Object.fromEntries(rangs), {
    apds9960: 5,
    bme280: 4,
    imp34dt05: 4,
    wsen_hids: 5,
    is_v1c: 2,
    i2c: 2,
  });
});

test('the colours of the LED come in their usual order', () => {
  const a = fausseApi();
  a.modules.steami.classes.Led.constantes = ['BLUE', 'GREEN', 'RED'];
  const ranges = membres(a, 'steami', 'Led')
    .filter((m) => m.genre === 'constante')
    .sort((x, y) => x.place - y.place);
  assert.deepEqual(
    ranges.map((m) => m.nom),
    ['RED', 'GREEN', 'BLUE'],
  );
});

test('apiSans leaves out the modules that a file of the project hides', () => {
  assert.equal(apiSans(api, ['main.py', 'random.txt', 'outils.py']), api);
  const sans = apiSans(api, ['main.py', 'Random.py']);
  assert.deepEqual(modules(sans), ['steami', 'steami_screen']);
  assert.deepEqual(membres(sans, 'random', null), []);
  assert.ok(api.modules.random);
});

test('modules gives those of the cards, then MicroPython, then the drivers', () => {
  const m = { classes: {}, instances: {}, fonctions: {}, constantes: [] };
  const autre = {
    modules: {
      apds9960: { ...m, source: 'lib' },
      bme280: { ...m, source: 'lib' },
      gc: { ...m, source: 'micropython' },
      steami: { ...m, source: 'lib' },
    },
  };
  assert.deepEqual(modules(autre), ['steami', 'gc', 'bme280', 'apds9960']);
});

test('morceaux separates the parameters, and the star that is not one', () => {
  const { parametres } = trouver(membres(api, 'steami', 'Screen'), 'subtitle');
  assert.deepEqual(
    morceaux(parametres).map((m) => [m.texte, m.parametre?.nom]),
    [
      ['*lines', 'lines'],
      ['color=DARK', 'color'],
    ],
  );
  const seul = morceaux([{ ...parametres[1] }]);
  assert.deepEqual([seul[0].texte, seul[0].parametre], ['*', null]);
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

const titres = (q) => chercher(q).map((r) => r.fonction.nom);

test('chercher finds what an extract imports, and the functions of Python', () => {
  assert.ok(titres('randint').includes('Nombre au hasard'));
  assert.ok(titres('random').includes('Choix au hasard'));
  assert.ok(titres('sqrt').includes('Racine carrée'));
  assert.equal(titres('print')[0], 'Afficher');
  assert.equal(titres('input()')[0], 'Poser une question');
  assert.ok(titres('while').includes('Répéter tant que'));
  // The extracts of the other cards are full of print() too.
  assert.ok(chercher('print').every((r) => r.fiche.module === null));
});

test('chercher puts the entry itself before its card', () => {
  assert.deepEqual(titres('hasard').slice(0, 2), ['Nombre au hasard', 'Choix au hasard']);
});

test('chercher does not search in the absence of a class', () => {
  assert.deepEqual(noms(chercher('null.')), []);
  assert.deepEqual(noms(chercher('undefined')), []);
});

test('apiValide accepts the format that membres reads, and nothing else', () => {
  assert.ok(apiValide(api));
  const avec = (changer) => {
    const autre = fausseApi();
    changer(autre, autre.modules.steami);
    return apiValide(autre);
  };
  for (const changer of [
    (a) => (a.format = 2),
    (a) => (a.version = 3),
    (a) => (a.modules = []),
    (a) => (a.modules.steami = null),
    (_, m) => (m.classes = null),
    (_, m) => (m.classes.Led = null),
    (_, m) => (m.classes.Led.init = null),
    (_, m) => (m.classes.Led.methodes = { on: 'color' }),
    (_, m) => (m.classes.Led.methodes.on = [[null, null]]),
    (_, m) => (m.classes.Led.methodes.on = [['color', 3]]),
    (_, m) => (m.classes.Led.constantes = [1]),
    (_, m) => (m.instances.Steami = 'x'),
    (_, m) => (m.fonctions.tone = null),
    (_, m) => (m.constantes = 'PAD'),
    (_, m) => (m.noms = [1]),
  ]) {
    assert.ok(!avec(changer), String(changer));
  }
  for (const rien of [null, undefined, '', [], {}]) assert.ok(!apiValide(rien));
});

test('chercher puts what only the sentence of the card matches last', () => {
  const fonction = (nom, phrase) => ({ nom, phrase, extrait: '' });
  const fiches = [
    { id: 'a', nom: 'A', classe: 'A', phrase: 'Parle de lune.', fonctions: [fonction('f', 'Un.')] },
    { id: 'b', nom: 'B', classe: 'B', phrase: 'Autre.', fonctions: [fonction('g', 'La lune.')] },
  ];
  assert.deepEqual(noms(chercher('lune', fiches)), ['B.g', 'A.f']);
});

test('fichePour gives the card of a class, of a method, of a function', () => {
  assert.deepEqual(fichePour('steami', null, 'Distance'), { fiche: 'distance', fonction: null });
  assert.deepEqual(fichePour('steami', 'Distance', 'read'), {
    fiche: 'distance',
    fonction: 'read',
  });
  assert.deepEqual(fichePour('steami', null, 'tone'), { fiche: 'son', fonction: 'tone' });
  assert.equal(fichePour('steami', 'Distance', 'begin'), null);
  assert.equal(fichePour('machine', null, 'Pin'), null);
});

test('a verb is found as it is typed, in the infinitive', () => {
  assert.equal(noms(chercher('allumer'))[0], 'Led.on');
  assert.ok(noms(chercher('attendre appui')).includes('Buttons.wait_for_press'));
  assert.ok(noms(chercher('afficher nombre')).includes('Screen.value'));
});
