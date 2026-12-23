import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi, fausseApiTypee } from '../src/reference/fausseApi.mjs';
import { PHRASES } from '../src/reference/types.mjs';
import { DE_CHAQUE_OBJET, NOMS_DE_PYTHON } from '../src/reference/nomsDeLaCarte.mjs';
import {
  controlerAilleurs,
  controlerPython,
  controlerReference,
  controlerTypes,
} from './controle-reference.mjs';

const PAGE = 'https://wiki.steami.cc/docs/software/micropython/capteurs/distance';

const fiche = (fonctions, reste = {}) => ({
  id: 'distance',
  nom: 'Distance',
  groupe: 'Capteurs',
  module: 'steami',
  classe: 'Distance',
  variable: 'distance',
  phrase: 'Mesure une distance.',
  page: PAGE,
  anciennes: false,
  fonctions,
  ...reste,
});
const LED = fiche([{ nom: 'on', phrase: 'Allume.', extrait: 'led.on(Led.RED)' }], {
  id: 'led',
  classe: 'Led',
  variable: 'led',
});
const ECRAN = fiche([{ nom: 'show', phrase: 'Montre.', extrait: 'ecran.show()' }], {
  id: 'ecran',
  classe: 'Screen',
  variable: 'ecran',
});

const controler = (...fiches) =>
  controlerReference({ fiches, communes: {}, api: fausseApi(), pages: new Set([PAGE]) });

// The problems of one extract, beside right cards.
const extrait = (nom, texte, reste = {}, base = {}) =>
  controler(fiche([{ nom, phrase: 'Phrase.', extrait: texte, ...reste }], base), LED, ECRAN);
const surLed = (nom, texte) =>
  controler({ ...LED, fonctions: [{ ...LED.fonctions[0], nom, extrait: texte }] });

const refuse = (problemes, ...motifs) => {
  assert.equal(problemes.length, 1, problemes.join('\n'));
  for (const motif of motifs) assert.match(problemes[0], motif);
};

test('right cards have no problem', () => {
  assert.deepEqual(extrait('read', 'mesure = distance.read()'), []);
  assert.deepEqual(surLed('off', 'led.off(color=Led.RED)'), []);
});

test('an unknown function, class or module is refused, with the card and the function', () => {
  refuse(
    extrait('lire', 'distance.read()\ndistance.lire()').slice(0, 1),
    /^distance\.lire: /,
    /steami\.Distance/,
  );
  refuse(controler(fiche([], { classe: 'Distances' })), /^distance: .*steami\.Distances/);
  refuse(controler(fiche([], { module: 'steamy' })), /^distance: .*steamy/);
  refuse(controler(fiche([], { classe: 'Pad', variable: 'pad' })), /Pad\(\).*pad/);
});

test('an unknown method or constant in an extract is refused', () => {
  refuse(
    extrait('read', 'distance.read()\ndistance.lire()'),
    /^distance\.read: /,
    /distance\.lire/,
  );
  refuse(surLed('on', 'led.on(Led.PURPLE)'), /^led\.on: /, /Led\.PURPLE/);
  refuse(surLed('on', 'led.on(Led.RED)\nLed.on(Led.RED)'), /Led\.on/);
});

test('a call that does not fit the parameters is refused', () => {
  refuse(surLed('on', 'led.on(couleur=Led.RED)').slice(0, 1), /couleur/);
  refuse(surLed('on', 'led.on(Led.RED, 1)'), /too many/);
  refuse(surLed('on', 'led.on()'), /missing.*color/);
  refuse(surLed('on', 'led.on(Led.RED, color=Led.RED)'), /color.*twice/);
  refuse(extrait('read', 'distance.read'), /without a call/);
});

test('*lines takes any number of arguments, what follows goes by name', () => {
  const sur = (texte) =>
    controler({ ...ECRAN, fonctions: [{ nom: 'subtitle', phrase: 'P.', extrait: texte }] });
  assert.deepEqual(sur("ecran.subtitle('a', 'b', 'c', color=(1, 2, 3))"), []);
  assert.deepEqual(sur('ecran.subtitle(str(ecran.width))'), []);
  refuse(sur("ecran.subtitle('a', couleur=1)"), /couleur/);
  refuse(sur("ecran.subtitle('a')\necran.width()"), /ecran\.width/);
});

test('a function of a module is checked as a method is', () => {
  const son = (texte) =>
    controler(
      fiche([{ nom: 'tone', phrase: 'P.', extrait: texte }], {
        id: 'son',
        classe: null,
        variable: null,
      }),
    );
  assert.deepEqual(son('tone(440, duration_ms=200)'), []);
  refuse(son('tone()'), /^son\.tone: /, /frequency/);
  refuse(son('tone(440, duree=200)'), /duree/);
});

test('the imports and the objects of other cards are listed, known and used', () => {
  const rouge = { module: 'steami_screen', nom: 'RED' };
  const texte = "distance.read()\necran.title('A', color=RED)";
  assert.deepEqual(extrait('read', texte, { imports: [rouge], objets: ['ecran'] }), []);
  refuse(extrait('read', texte, { objets: ['ecran'] }), /RED/);
  refuse(extrait('read', texte, { imports: [rouge] }), /ecran/);
  const rose = { module: 'steami_screen', nom: 'PINK' };
  refuse(extrait('read', 'distance.read()', { imports: [rose] }), /steami_screen\.PINK/);
  refuse(extrait('read', 'distance.read()', { imports: [rouge] }), /RED.*not used/);
  refuse(extrait('read', 'distance.read()', { objets: ['radio'] }), /radio/);
  refuse(extrait('read', 'distance.read()', { objets: ['led'] }), /led.*not used/);
});

test('an extract uses its function, knows its names and hides none', () => {
  refuse(extrait('read', 'distance.cm()'), /does not use/);
  refuse(extrait('read', 'print(mesur)\nmesure = distance.read()'), /mesur/);
  refuse(extrait('read', 'led = distance.read()'), /led/);
  refuse(extrait('read', 'max = distance.read()'), /max/);
  refuse(extrait('read', 'from steami import Led\ndistance.read()'), /import/);
  refuse(extrait('read', 'distance.read('), /syntax/);
});

test('loops, functions, lists and formatted texts define their names', () => {
  const base = { module: null, classe: null, variable: null, page: null };
  const seul = (texte, reste) => extrait('Titre libre', texte, reste, base);
  const texte = [
    'notes = [12, 15]',
    'for i, note in enumerate(notes):',
    "    print(f'{i} : {note}')",
    'def double(x, fois=2):',
    '    return x * fois',
    'doubles = [double(n) for n in notes]',
    'notes[0] = 13',
    'total = 0',
    'total += 1',
  ].join('\n');
  assert.deepEqual(seul(texte), []);
  refuse(seul("print(f'{absent}')"), /absent/);
  const hasard = { imports: [{ module: 'random', nom: 'randint' }] };
  assert.deepEqual(seul('de = randint(1, 6)', hasard), []);
  refuse(seul('de = randint(1)', hasard), /missing.*b/);
});

const parmi = (problemes, motif) =>
  assert.ok(
    problemes.some((p) => motif.test(p)),
    `${motif} not in: ${problemes.join(' | ')}`,
  );

test('the arguments of a constructor are checked', () => {
  parmi(extrait('read', 'distance.read()\nDistance(3)'), /Distance: too many/);
  parmi(extrait('read', 'mesure = Distance(3).read()'), /Distance: too many/);
});

test('an object or a constant is not called', () => {
  parmi(extrait('read', 'distance.read()\ndistance()'), /distance is not a function/);
  const rouge = { imports: [{ module: 'steami_screen', nom: 'RED' }] };
  parmi(extrait('read', 'distance.read()\nRED()', rouge), /RED is not a function/);
});

test('an argument by position after one by name is refused, whatever is called', () => {
  const titre = { nom: 'title', phrase: 'P.', extrait: "ecran.title(color=1, 'a')" };
  parmi(controler({ ...ECRAN, fonctions: [titre] }), /after/);
  parmi(extrait('read', 'distance.read()\nprint(sep=1, 2)'), /after/);
});

test('an extract that starts with a space or an empty line is refused', () => {
  refuse(extrait('read', ' distance.read()'), /starts with/);
  refuse(extrait('read', '\ndistance.read()'), /starts with/);
});

test('what the check cannot follow is refused: stars, other names, call results', () => {
  parmi(surLed('on', 'liste = [1]\nled.on(*liste)'), /\* or \*\*/);
  parmi(surLed('on', 'table = 1\nled.on(**table)'), /\* or \*\*/);
  parmi(extrait('read', 'distance.read()\nd = distance'), /distance.*another name/);
  parmi(extrait('read', 'distance.read()\nliste = [distance]'), /distance.*another name/);
  parmi(extrait('read', 'distance.read()\nd = Distance'), /Distance.*another name/);
  parmi(extrait('read', 'distance.read().x'), /only of a name/);
  parmi(extrait('read', 'distance.read()\n(distance).lire()'), /only of a name/);
});

test('a page of the wiki that is not known is refused', () => {
  refuse(controler(fiche([], { page: `${PAGE}s` })), /^distance: .*distances/);
});

test('two cards do not share an identifier or a variable, nor a function its name', () => {
  refuse(controler(LED, { ...LED, variable: 'led2', fonctions: [] }), /led.*twice/);
  refuse(controler(LED, { ...LED, id: 'led2', fonctions: [] }), /variable led/);
  refuse(
    controler({ ...LED, fonctions: [LED.fonctions[0], LED.fonctions[0]] }),
    /^led\.on: .*twice/,
  );
});

test('a common sentence is for a method that exists', () => {
  const avec = (communes) =>
    controlerReference({ fiches: [], communes, api: fausseApi(), pages: new Set() });
  assert.deepEqual(avec({ steami: { begin: 'Démarre.' } }), []);
  refuse(avec({ steami: { commencer: 'Démarre.' } }), /steami.*commencer/);
});

test('the line that follows the creation of an object is checked too', () => {
  const avec = (demarrage) => controler({ ...ECRAN, demarrage });
  assert.deepEqual(avec('ecran.show()'), []);
  refuse(avec('ecran.demarrer()'), /^ecran: ecran\.demarrer\(\): /, /does not exist/);
});

test('what we add to the types of the API exists in it', () => {
  const types = (reste) =>
    controlerTypes({ phrases: PHRASES, resultats: {}, api: fausseApiTypee(), ...reste });
  assert.deepEqual(types(), []);
  const sans = fausseApiTypee();
  sans.types.Face.valeurs = sans.types.Face.valeurs.slice(1);
  refuse(types({ api: sans }), /Face: no text 'happy'/);
  delete sans.types.Face;
  refuse(types({ api: sans }), /Face: no such type/);
  // A file made before the types.
  assert.deepEqual(types({ api: fausseApi() }), []);
  assert.deepEqual(types({ resultats: { random: { randint: 'int' } } }), []);
  refuse(types({ resultats: { random: { des: 'int' } } }), /random\.des does not exist/);
  refuse(types({ resultats: { maths: { pi: 'float' } } }), /maths\.pi/);
});

test('the names of Python are those of the firmware', () => {
  const python = [...NOMS_DE_PYTHON].filter((nom) => !DE_CHAQUE_OBJET.includes(nom));
  assert.deepEqual(controlerPython({ python }), []);
  refuse(controlerPython({ python: [...python, 'nouveau'] }), /nouveau.*missing/);
  refuse(controlerPython({ python: python.slice(1) }), new RegExp(`${python[0]}.*firmware`));
  // A file made before them.
  assert.deepEqual(controlerPython(fausseApi()), []);
});

test('the names of elsewhere are not on the board, and what replaces them is', () => {
  const avec = (noms) => ({
    modules: Object.fromEntries(Object.entries(noms).map(([m, n]) => [m, { noms: n }])),
  });
  const carte = {
    time: ['ticks_ms', 'ticks_us', 'ticks_diff'],
    math: ['sqrt'],
    random: ['choice', 'randrange'],
    machine: ['Pin'],
  };
  assert.deepEqual(controlerAilleurs(avec(carte)), []);
  refuse(controlerAilleurs(avec({ ...carte, math: ['sqrt', 'gcd'] })), /math\.gcd.*on the board/);
  refuse(controlerAilleurs(avec({ ...carte, machine: ['DAC'] })), /machine\.DAC/);
  refuse(
    controlerAilleurs(avec({ ...carte, time: ['ticks_us', 'ticks_diff'] })),
    /chronoMs.*time\.ticks_ms/,
  );
  // A file made before the lists of names.
  assert.deepEqual(controlerAilleurs(fausseApi()), []);
});
