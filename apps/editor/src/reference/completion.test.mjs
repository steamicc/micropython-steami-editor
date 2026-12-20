import assert from 'node:assert/strict';
import test from 'node:test';
import { CompletionContext } from '@codemirror/autocomplete';
import { cleUsages, completer, dejaEcrit, insertion } from './completion.mjs';
import { etatEssai } from './etatEssai.mjs';
import { fausseApi } from './fausseApi.mjs';
import { apiDuProjet, moduleDuFichier } from './fichiers.mjs';
import { completerApi } from './micropython.mjs';

const source = completer(fausseApi());

function proposer(texte, explicite = false) {
  const etat = etatEssai(texte);
  return source(new CompletionContext(etat, etat.selection.main.head, explicite));
}
// In the order shown before anything is typed.
const ranger = (options) =>
  [...options].sort(
    (a, b) => (b.boost ?? 0) - (a.boost ?? 0) || (a.sortText < b.sortText ? -1 : 1),
  );
const labels = (texte, explicite) => {
  const r = proposer(texte, explicite);
  return r && ranger(r.options).map((o) => o.label);
};

// The program after the proposal is accepted, with the cursor.
function accepter(texte, label) {
  const etat = etatEssai(texte);
  const r = proposer(texte, true);
  const option = r.options.find((o) => o.label === label);
  assert.ok(option, `${label} in ${texte}`);
  const suite = etat.update(insertion(etat, option, r.from, etat.selection.main.head)).state;
  const doc = suite.doc.toString();
  const { head } = suite.selection.main;
  return `${doc.slice(0, head)}|${doc.slice(head)}`.split('\n').at(-1);
}

const DEBUT =
  'import steami as s\nfrom steami import Distance, Led, Pad, Screen, Steami, tone\n' +
  'distance = Distance()\nled = Led()\necran = Screen()\n';

test('after an object: its methods, the useful ones first, then the rest', () => {
  assert.deepEqual(labels(`${DEBUT}distance.|`), ['read', 'cm', 'set_mode', 'begin']);
  assert.deepEqual(labels(`${DEBUT}led.o|`), ['on', 'off', 'RED', 'GREEN', 'BLUE']);
  assert.deepEqual(labels(`${DEBUT}ecran.|`), ['title', 'subtitle', 'show', 'width']);
  assert.deepEqual(labels(`${DEBUT}Steami.|`), ['begin']);
  assert.deepEqual(labels(`${DEBUT}s.Pad(1).|`), ['read']);
});

test('the order is the one of the cards, whatever the one of the file', () => {
  const api = fausseApi();
  api.modules.steami.classes.Distance.methodes = { begin: [], autre: [], cm: [], read: [] };
  const etat = etatEssai(`${DEBUT}distance.|`);
  const { options } = completer(api)(new CompletionContext(etat, etat.doc.length, false));
  assert.deepEqual(
    ranger(options).map((o) => o.label),
    ['read', 'cm', 'autre', 'begin'],
  );
});

test('after a class: its constants, then its methods', () => {
  assert.deepEqual(labels(`${DEBUT}Led.|`), ['RED', 'GREEN', 'BLUE', 'on', 'off']);
  assert.deepEqual(labels(`${DEBUT}led.on(s.Led.|`), ['RED', 'GREEN', 'BLUE', 'on', 'off']);
});

test('after a module: its public names', () => {
  assert.deepEqual(labels('import random\nrandom.|'), ['randint']);
  assert.equal(labels(`${DEBUT}s.|`)[0], 'Screen');
  assert.ok(labels(`${DEBUT}s.|`).includes('PAD_P24'));
});

test('each proposal has its sentence', () => {
  const { options, from } = proposer(`${DEBUT}distance.re|`);
  assert.match(options.find((o) => o.label === 'read').phrase, /^Donne la distance/);
  assert.equal(options.find((o) => o.label === 'set_mode').phrase, null);
  assert.equal(from, `${DEBUT}distance.`.length);
});

test('in a program not finished', () => {
  const attendu = ['read', 'cm', 'set_mode', 'begin'];
  for (const code of [
    'mesure = distance.|',
    'ecran.value(distance.|',
    'ecran.value(distance.|\necran.show()\n',
    'if distance.|',
    'if distance.|\n    ecran.show()\n',
    'while True:\n    mesure = distance.|\n    ecran.show()\n',
    "ecran.title('abc\nx = distance.|",
    'ecran.title(\nwhile True:\n    distance.|\n    ecran.show()\n',
    'for i in range(distance.|',
    'x = [1, distance.|',
    "print(f'{distance.|",
    "print(f'{distance.|}')",
  ]) {
    assert.deepEqual(labels(DEBUT + code), attendu, code);
  }
});

test('nothing where nothing is known', () => {
  for (const code of [
    'inconnu.|',
    '3.|',
    '# distance.|',
    "'distance.|",
    "print('distance.|')",
    "'''\ndistance.|\n'''",
    "print(f'distance.|')",
    "print(f'{led:di|}')",
    'import outils\noutils.|',
  ]) {
    assert.equal(proposer(DEBUT + code), null, code);
    assert.equal(proposer(DEBUT + code, true), null, `${code} (Ctrl+Space)`);
  }
});

test('after import and from: the modules', () => {
  const modules = ['steami', 'steami_screen', 'random'];
  for (const code of ['import |', 'from |', 'import s|', 'import outils, |', 'x = 1\nfrom ste|']) {
    assert.deepEqual(labels(code), modules, code);
  }
  assert.deepEqual(labels('from steami im|'), ['import']);
  for (const code of [
    'import steami as s|',
    'from outils import |',
    'from steami import Led as |',
  ]) {
    assert.equal(proposer(code, true), null, code);
  }
});

test('an import that is finished is left alone: Enter goes to the next line', () => {
  for (const code of [
    'from steami import *|',
    'from steami import (Led)|',
    'from steami import Led;|',
    'from steami import Led |',
    'import steami;|',
    'import steami |',
    'from .|',
    'from steami.|',
    'import steami.|',
  ]) {
    assert.equal(proposer(code), null, code);
  }
});

test('after from steami import: its public names, once each', () => {
  const tout = ['Distance', 'Led', 'Pad', 'Screen', 'Steami', 'tone', 'PAD_P24'];
  for (const code of ['from steami import |', 'from steami import Di|', 'from steami import (|']) {
    assert.deepEqual([...labels(code)].sort(), [...tout].sort(), code);
  }
  const reste = tout.filter((n) => n !== 'Led');
  for (const code of [
    'from steami import Led, |',
    'from steami import Led as L, |',
    'from steami import (Led,\n    |',
    'from steami import (\n    Led,\n    S|\n)\n',
  ]) {
    assert.deepEqual([...labels(code)].sort(), [...reste].sort(), code);
  }
});

test('without a dot: the names of the program, Python, after two letters', () => {
  assert.equal(proposer(`${DEBUT}d|`), null);
  assert.equal(proposer(`${DEBUT}|`), null);
  const vus = labels(`${DEBUT}def mesurer(seuil):\n    di|`);
  for (const nom of ['distance', 'seuil', 'mesurer', 'print', 'while', 's']) {
    assert.ok(vus.includes(nom), nom);
  }
  assert.ok(vus.indexOf('seuil') < vus.indexOf('while'));
  for (const nom of ['Humidity', 'breakpoint', 'UnicodeWarning']) assert.ok(!vus.includes(nom));
  assert.ok(labels(`${DEBUT}|`, true).includes('distance'));
});

test('an exception is offered where it is caught or raised only', () => {
  const connue = (code) => labels(DEBUT + code)?.includes('ValueError') ?? false;
  for (const code of [
    'raise Val|',
    'if x: raise Val|',
    'try:\n    pass\nexcept Val|',
    'except (OSError, Val|',
  ]) {
    assert.ok(connue(code), code);
  }
  for (const code of ['x = val|', 'print(val|']) assert.ok(!connue(code), code);
});

test('nothing where a new name is given', () => {
  for (const code of [
    'def di|',
    'class Di|',
    'def f(di|',
    'def f(a, di|',
    'for di|',
    'for i, di|',
    'with x as di|',
    'lambda di|',
    '123|',
  ]) {
    assert.equal(proposer(DEBUT + code), null, code);
  }
  assert.ok(proposer(`${DEBUT}for i in di|`));
  assert.ok(proposer(`${DEBUT}def f(a=di|`));
});

test('accepting writes the call, with the cursor where the program goes on', () => {
  assert.equal(accepter(`${DEBUT}distance.re|`, 'read'), 'distance.read()|');
  assert.equal(accepter(`${DEBUT}led.|`, 'on'), 'led.on(|)');
  assert.equal(accepter(`${DEBUT}led.|`, 'RED'), 'led.RED|');
  assert.equal(accepter(`${DEBUT}ecran.|`, 'width'), 'ecran.width|');
  assert.equal(accepter(`${DEBUT}led.|(Led.RED)`, 'on'), 'led.on|(Led.RED)');
  assert.equal(accepter(`${DEBUT}x = Di|`, 'Distance'), 'x = Distance()|');
  assert.equal(accepter(`${DEBUT}x = Pa|`, 'Pad'), 'x = Pad(|)');
  assert.equal(accepter(`${DEBUT}pri|`, 'print'), 'print(|)');
  assert.equal(accepter(`${DEBUT}whi|`, 'while'), 'while|');
  assert.equal(accepter(`${DEBUT}Stea|`, 'Steami'), 'Steami|');
  assert.equal(accepter('def un():\n    pass\nun|', 'un'), 'un()|');
  assert.equal(accepter('def un(a):\n    pass\nun|', 'un'), 'un(|)');
});

test('accepting in a word replaces all of it, and keeps its parentheses', () => {
  assert.equal(accepter(`${DEBUT}led.o|ff`, 'on'), 'led.on(|)');
  assert.equal(accepter(`${DEBUT}led.o|ff()`, 'on'), 'led.on(|)');
  assert.equal(accepter(`${DEBUT}distance.re|ad()`, 'read'), 'distance.read()|');
  assert.equal(accepter(`${DEBUT}distance.|cm()`, 'read'), 'distance.read()|');
  assert.equal(accepter(`${DEBUT}x = di|stance`, 'distance'), 'x = distance|');
  // Just before another word: this one stays.
  assert.equal(accepter(`${DEBUT}x = di|valeur`, 'distance'), 'x = distance|valeur');
  // Not in a word yet.
  assert.equal(accepter(`${DEBUT}x = |led`, 'distance'), 'x = distance|led');
});

test('dejaEcrit: accepting would change nothing', () => {
  const deja = (code, label) => {
    const etat = etatEssai(DEBUT + code);
    const { options } = proposer(DEBUT + code, true);
    return dejaEcrit(
      etat,
      options.find((o) => o.label === label),
    );
  };
  assert.ok(deja('x = distance|', 'distance'));
  assert.ok(!deja('distance.read|', 'read'));
  assert.ok(!deja('distance.read|()', 'read'));
  assert.ok(!deja('x = dis|', 'distance'));
});

test('the name alone where a call would be wrong', () => {
  assert.equal(accepter('from steami import Di|', 'Distance'), 'from steami import Distance|');
  assert.equal(accepter('from steami import to|', 'tone'), 'from steami import tone|');
  assert.equal(accepter('import ra|', 'random'), 'import random|');
  assert.equal(accepter('def un():\n    pass\n@un|', 'un'), '@un|');
  assert.equal(accepter('try:\n    pass\nexcept OSE|', 'OSError'), 'except OSError|');
  assert.equal(accepter(`${DEBUT}class A(Di|`, 'Distance'), 'class A(Distance|');
  for (const avant of ['x: ', 'x: list[', 'def f(a: ', 'def f(a, b: ', 'def f() -> ']) {
    assert.equal(accepter(`${DEBUT}${avant}Di|`, 'Distance'), `${avant}Distance|`);
  }
  assert.equal(accepter(`${DEBUT}x: Led = Di|`, 'Distance'), 'x: Led = Distance()|');
});

const NOMMES = (code, explicite) =>
  (labels(DEBUT + code, explicite) ?? []).filter((l) => l.endsWith('='));

test('the optional parameters are offered by name, once the required ones are given', () => {
  for (const [code, attendus] of Object.entries({
    "ecran.title('Bonjour',co|)": ['color='],
    "ecran.title('Bonjour', co|": ['color='],
    "ecran.title('Bonjour',\n    co|)": ['color='],
    "ecran.title(text='Bonjour', co|)": ['color='],
    'ecran.title(*textes, co|)': ['color='],
    "ecran.subtitle('a', 'b', co|)": ['color='],
    'ecran.subtitle(co|)': ['color='],
    'tone(440, du|)': ['duration_ms='],
    'led.off(co|)': ['color='],
    "x = [ecran.title('a', co|)]": ['color='],
    "ecran.title('a', co|=RED)": ['color='],
    // Not yet, already given, or not the start of an argument.
    'ecran.title(co|)': [],
    "ecran.title(co|, 'a')": [],
    "ecran.title('a', RED, co|)": [],
    "ecran.title('a', color=RED, co|)": [],
    "ecran.title('a', co|, color=RED)": [],
    "ecran.title('a', color=co|)": [],
    "ecran.title('a', 1 + co|)": [],
    "ecran.title('a', [co|])": [],
    "ecran.title('a', (co|))": [],
    "ecran.title('a', str(co|))": [],
    "ecran.title('a').co|": [],
    'Led.off(co|)': [],
    'led.off(co| for x in y)': [],
    'led.off(co|, *liste)': [],
    'led.off(*co|)': [],
    'inconnu(1, co|)': [],
    'co|': [],
  })) {
    assert.deepEqual(NOMMES(code), attendus, code);
  }
  assert.equal(labels(`${DEBUT}compteur = 1\necran.title('a', co|)`)[0], 'color=');
  assert.deepEqual(NOMMES("ecran.title('a', |)", true), ['color=']);
  assert.deepEqual(NOMMES("ecran.title('a',|)", true), ['color=']);
  assert.deepEqual(NOMMES("ecran.title('a' |)", true), []);
  assert.deepEqual(NOMMES('led.off(|)', true), ['color=']);
  for (const code of [
    "ecran.title('a', [|])",
    "ecran.title('a', x == |)",
    'led.off(1 + |)',
    'led.off(not |)',
    'led.off(*|)',
    'led.off(lambda: |)',
    'led.off(1 if x else |)',
    'led.off(1 |)',
  ]) {
    assert.deepEqual(NOMMES(code, true), [], code);
  }
  const { options } = proposer(`${DEBUT}ecran.title('a', co|)`);
  assert.match(options.find((o) => o.label === 'color=').phrase, /GRAY par défaut/);
  const sans = proposer(`${DEBUT}led.off(co|)`).options;
  assert.equal(sans.find((o) => o.label === 'color=').phrase, 'Facultatif.');
});

test('MicroPython takes by name only what it says', () => {
  const api = fausseApi();
  api.modules.random.fonctions.seed = [
    ['n', 'None'],
    ['nom', '8', true],
  ];
  const etat = etatEssai('import random\nrandom.seed(no|)');
  const { options } = completer(api)(new CompletionContext(etat, etat.selection.main.head, false));
  const vus = options.map((o) => o.label).filter((l) => l.endsWith('='));
  assert.deepEqual(vus, ['nom=']);
});

test('accepting a parameter writes its =, once', () => {
  const avant = `${DEBUT}ecran.title('a', `;
  assert.equal(accepter(`${avant}co|)`, 'color='), "ecran.title('a', color=|)");
  assert.equal(accepter(`${avant}co|lor)`, 'color='), "ecran.title('a', color=|)");
  assert.equal(accepter(`${avant}co|=RED)`, 'color='), "ecran.title('a', color|=RED)");
  assert.equal(accepter(`${avant}co|l = RED)`, 'color='), "ecran.title('a', color| = RED)");
});

test('a statement starts with the words of Python, whatever is before', () => {
  const debut = `${DEBUT}x = 1\n`;
  for (const [code, mot] of Object.entries({
    'wh|': 'while',
    'fo|': 'for',
    'led.off(); fo|': 'for',
    'if x:\n    pass\nels|': 'else',
    'try:\n    pass\nexc|': 'except',
    'from steami im|': 'import',
    'if x an|': 'and',
    [`a = "l'eau"; wh|`]: 'while',
  })) {
    const tape = code.match(/(\w+)\|$/)[1];
    const gardes = labels(debut + code).filter((l) => l.startsWith(tape));
    assert.equal(gardes[0], mot, code);
  }
});

test('an apostrophe in a text does not stop the list', () => {
  for (const texte of [`"l'eau"`, `'l\\'eau'`, `"""l'eau"""`]) {
    assert.equal(labels(`${DEBUT}a = ${texte}\ndistance.re|`)[0], 'read', texte);
    assert.equal(labels(`${DEBUT}print(${texte}, distance.re|)`)[0], 'read', texte);
    assert.equal(labels(`${DEBUT}a = ${texte.slice(0, -3)}|`), null, texte);
  }
});

test('a word of Python is offered where it is right only', () => {
  const a = (code, mot) => labels(DEBUT + code)?.includes(mot) ?? false;
  for (const code of [
    'co|',
    'while True:\n    co|',
    'if x: co|',
    'x = 1; co|',
    'x = 1 + \\\n    2; co|',
    '# C:\\\nco|',
    'ecran.title(\nwhile True:\n    co|',
  ]) {
    assert.ok(a(code, 'continue'), code);
    assert.ok(!a(code, 'and'), code);
  }
  for (const code of [
    "ecran.title('Bonjour',co|)",
    'ecran.title(\n    co|\n)',
    'x = co|',
    'x = {1: co|}',
    'x = y[1:co|]',
    'if co|',
    'x = lambda a: co|',
    'x: co|',
    'return co|',
    'x = 1 + \\\n    co|',
  ]) {
    assert.ok(!a(code, 'continue'), code);
    assert.ok(a(code, 'not'), code);
  }
  assert.ok(a('if x an|', 'and'));
  assert.ok(a('async de|', 'def'));
  assert.ok(a('x = 1 if y el|', 'else'));
  assert.ok(a('if x:\n    pass\nel|', 'else'));
  assert.ok(a('if x:\n    pass\nelse:\n    pa|', 'pass'));
});

// ---- The names to import.

// The whole program once the proposal is accepted.
function programme(texte, label) {
  const etat = etatEssai(texte);
  const r = proposer(texte);
  const option = r.options.find((o) => o.label === label);
  assert.ok(option, `${label} in ${texte}`);
  return etat
    .update(insertion(etat, option, r.from, etat.selection.main.head))
    .state.doc.toString();
}
const importe = (texte, nom) =>
  proposer(texte)?.options.find((o) => o.label === nom)?.importe ?? null;

test('a name that the program does not have comes with its import', () => {
  assert.equal(
    programme('ecran = Scr|', 'Screen'),
    'from steami import Screen\n\necran = Screen()',
  );
  assert.equal(
    programme('from steami import Led\n\nled = Led()\nton|', 'tone'),
    'from steami import Led, tone\n\nled = Led()\ntone()',
  );
  assert.equal(
    programme('from steami import Led\n\nx = ran|', 'random'),
    'from steami import Led\nimport random\n\nx = random',
  );
  assert.equal(
    programme('def f():\n    x = randi|', 'randint'),
    'from random import randint\n\ndef f():\n    x = randint()',
  );
});

test('it comes after what the program and Python have, the cards first', () => {
  assert.deepEqual(labels('discret = 1\nx = di|').slice(0, 1), ['discret']);
  const vus = labels('discret = 1\nx = di|');
  assert.ok(vus.indexOf('dict') < vus.indexOf('Distance'));
  // Screen of steami, not the one of the module below it; once.
  const api = fausseApi();
  api.modules.steami_screen.classes.Screen = api.modules.steami.classes.Screen;
  const etat = etatEssai('x = Scr|');
  const { options } = completer(api)(new CompletionContext(etat, etat.doc.length, false));
  const ecrans = options.filter((o) => o.label === 'Screen');
  assert.deepEqual(
    ecrans.map((o) => o.importe),
    [{ module: 'steami', nom: 'Screen' }],
  );
});

test('a name of the student is never hidden by an import', () => {
  for (const code of [
    'def tone(a):\n    pass\nton|',
    'tone = 1\nx = ton|',
    'from steami import tone\nton|',
    // Given below.
    'def f():\n    ton|\n\ndef tone(a):\n    pass\n',
    'def f(tone):\n    ton|',
    // Perhaps from a module that nobody knows.
    'from outils import *\ntone(1)\nton|',
  ]) {
    assert.equal(importe(code, 'tone'), null, code);
  }
});

test('at the start of a statement: functions and modules, not Screen()', () => {
  assert.equal(importe('Scr|', 'Screen'), null);
  assert.equal(importe('if x:\n    Dist|', 'Distance'), null);
  assert.ok(importe('ton|', 'tone'));
  assert.ok(importe('ran|', 'random'));
  assert.ok(importe('Stea|', 'Steami'));
  assert.ok(importe('x = Scr|', 'Screen'));
});

// What the file says of the functions: cos() gives a number, tone() and seed() nothing.
const sourceDebut = (() => {
  const api = fausseApi();
  const { steami, random } = api.modules;
  steami.fonctions.no_tone = [];
  steami.fonctions.key_from_text = [['text', null]];
  steami.fonctions.wait_key = [];
  steami.types = {
    tone: { parametres: {}, retour: ['None'] },
    key_from_text: { parametres: {}, retour: ['tuple[int, int]'] },
    wait_key: { parametres: {}, retour: ['int', 'None'] },
  };
  random.fonctions.seed = [];
  return completer(api);
})();
const IMPORTS =
  'import random\nfrom random import randint, seed\n' +
  'from steami import PAD_P24, Led, Steami, key_from_text, no_tone, tone, wait_key\n';
const auDebut = (code) => {
  const etat = etatEssai(code);
  const r = sourceDebut(new CompletionContext(etat, etat.selection.main.head, true));
  return r?.options.map((o) => o.label) ?? [];
};
// Each name is asked with its first two letters, with its import to write then already written.
const verifierNoms = (noms, avant, attendu) => {
  for (const nom of noms) {
    for (const entete of ['', IMPORTS]) {
      const code = `${entete}${avant}${nom.slice(0, 2)}|`;
      assert.equal(auDebut(code).includes(nom), attendu, `${nom} in ${code}`);
    }
  }
};
const PERDUS = ['randint', 'key_from_text', 'Led', 'PAD_P24', 'len', 'str', 'True', 'None'];

test('at the start of a statement: what does something alone', () => {
  const utiles = ['tone', 'no_tone', 'seed', 'wait_key', 'Steami', 'random', 'print'];
  for (const avant of ['', 'if x:\n    ', 'x = 1; ', 'if x: ']) {
    verifierNoms([...utiles, 'setattr', 'super'], avant, true);
  }
  // in is a word of Python: one letter more.
  assert.ok(auDebut('inp|').includes('input'));
});

test('at the start of a statement: not a name whose result would be lost', () => {
  for (const avant of ['', 'if x:\n    ', 'x = 1; ', 'if x: ']) {
    verifierNoms([...PERDUS, 'False', 'not', 'lambda'], avant, false);
  }
});

test('where a value goes, all of them are there', () => {
  for (const avant of ['x = ', 'print(', 'def f():\n    return ', 'if ']) {
    verifierNoms([...PERDUS, 'False', 'not', 'lambda', 'tone', 'print'], avant, true);
  }
});

test('at the start of a statement: the names of the student, whatever they hold', () => {
  const siens =
    `${IMPORTS}broche = PAD_P24\ncouleur = Led.RED\ntirage = randint\nModele = Led\n` +
    'led = Led()\ndef jouer():\n    pass\n';
  for (const nom of ['broche', 'couleur', 'tirage', 'Modele', 'led', 'jouer']) {
    assert.ok(auDebut(`${siens}${nom.slice(0, 2)}|`).includes(nom), nom);
    assert.ok(auDebut(`${siens}def f():\n    ${nom.slice(0, 2)}|`).includes(nom), nom);
  }
});

// Otherwise Enter would write the longer name.
test('at the start of a statement: a name typed whole is there, above a longer one', () => {
  const cas = [
    ['len_max = 1\nlen|', 'len'],
    ['not_vu = 1\nnot|', null],
    ['from random import randint\nrandint_x = 1\nrandint|', 'randint'],
    ['from steami import Led\nled = Led()\nLed|', 'Led'],
    ['Led_x = 1\nLed|', 'Led'],
    ['None_x = 1\nNone|', null],
  ];
  for (const [code, attendu] of cas) {
    const lus = auDebut(code);
    assert.equal(lus.includes(code.match(/(\w*)\|$/)[1]), attendu !== null, code);
    // The list that came with the first letters is asked again.
    const mot = code.match(/(\w*)\|$/)[1];
    const etat = etatEssai(code.replace(`${mot}|`, `${mot.slice(0, 2)}|`));
    const lu = sourceDebut(new CompletionContext(etat, etat.selection.main.head, false));
    assert.ok(!lu.validFor(mot), code);
    assert.ok(lu.validFor(mot.slice(0, 2)), code);
  }
});

test('print typed whole as the last word of the program is still offered', () => {
  for (const avant of ['', 'x = 1\n', 'def f():\n    ']) {
    for (const apres of ['', '\n', '\nx = 1\n']) {
      const texte = `${avant}print|${apres}`;
      assert.ok(labels(texte)?.includes('print'), JSON.stringify(texte));
    }
  }
  assert.equal(accepter('print|', 'print'), 'print(|)');
  // Enter goes to the next line.
  assert.ok(passe('print|'));
});

test('at the start of a statement: an import with as or * changes nothing', () => {
  const noms = auDebut(
    'from steami import Led as Lampe, tone as son\nfrom random import *\nx = 1\n|',
  );
  assert.ok(noms.includes('son'));
  assert.ok(noms.includes('seed'));
  for (const nom of ['Lampe', 'randint']) assert.ok(!noms.includes(nom), nom);
});

test('no import where a name cannot be one, nor without a letter', () => {
  for (const code of ['def to|', 'for ra|', 'except Di|', 'raise Di|', "'to|", 'from steami im|']) {
    assert.ok(!proposer(code)?.options.some((o) => o.importe), code);
  }
  assert.ok(!proposer('x = |', true).options.some((o) => o.importe));
});

test('a name typed whole: Enter goes to the next line, Tab imports it', () => {
  for (const code of ['x = Screen|', 'x = screen|']) {
    const etat = etatEssai(code);
    const option = proposer(code).options.find((o) => o.label === 'Screen');
    assert.ok(dejaEcrit(etat, option, { entree: true }), code);
    assert.ok(!dejaEcrit(etat, option), code);
  }
  const etat = etatEssai('x = Scree|');
  const option = proposer('x = Scree|').options.find((o) => o.label === 'Screen');
  assert.ok(!dejaEcrit(etat, option, { entree: true }));
});

// What Enter does with the first row of the list: true, the next line.
function passe(code, explicite = false) {
  const r = proposer(code, explicite);
  const mot = code.slice(0, code.indexOf('|')).match(/\w*$/)[0];
  const options = ranger(r.options).filter((o) => o.label.startsWith(mot));
  const option = options.find((o) => o.label === mot) ?? options[0];
  return dejaEcrit(etatEssai(code), option, { entree: true });
}

test('Enter in an import between parentheses: the next line, until a letter is typed', () => {
  for (const debut of ['', 'x = 1\n']) {
    assert.ok(passe(`${debut}from steami import (|`), debut);
    assert.ok(passe(`${debut}from steami import (\n    Screen,|`), debut);
    assert.ok(passe(`${debut}from steami import (\n    Screen,\n    |\n)`), debut);
    assert.ok(passe(`${debut}from steami import (\nScreen, |`), debut);
    assert.ok(!passe(`${debut}from steami import (\n    Screen,\n    Di|`), debut);
  }
  // On one line, the statement is not finished.
  assert.ok(!passe('from steami import |'));
  assert.ok(!passe('from steami import Screen, |'));
});

test('Enter after the whole name of something known: the next line', () => {
  assert.ok(passe('def un():\n    pass\nx = un|'));
  assert.ok(passe('def un():\n    pass\nun_autre = 1\nx = un|'));
  assert.ok(passe('rssi = 1\nrssi_courant = {}\nx = rssi|'));
  assert.ok(passe('x = print|'));
  assert.ok(passe(`${DEBUT}tone|`));
  assert.ok(!passe('def un():\n    pass\nun_autre = 1\nx = un_|'));
});

test('Enter still chooses after a dot', () => {
  assert.ok(!passe(`${DEBUT}distance.|`));
  assert.ok(!passe(`${DEBUT}distance.read|`));
});

test('Enter chooses in a list asked for with Ctrl+Space', () => {
  assert.ok(!passe('from steami import (|', true));
  assert.ok(!passe('from steami import (\n    Screen,|', true));
  assert.ok(!passe('def un():\n    pass\nx = un|', true));
  assert.ok(!passe('x = Screen|', true));
  // Nothing to write.
  assert.ok(passe('rssi = 1\nx = rssi|', true));
});

test('fewer letters: the list is asked again', () => {
  const { validFor } = proposer('x = scr|');
  assert.ok(validFor('scree'));
  assert.ok(!validFor('sc'));
  assert.ok(!validFor('scr('));
});

// ---- The order that the examples give.

const USAGES = {
  'objet steami.Screen': { begin: 9, show: 8, width: 2 },
  'objet steami.Distance': { begin: 5, cm: 3 },
  'classe steami.Led': { BLUE: 2 },
  'module steami': { tone: 5, Screen: 3 },
  'objet .list': { pop: 1 },
};
const ranges = (texte, usages = USAGES, explicite = false) => {
  const etat = etatEssai(texte);
  const contexte = new CompletionContext(etat, etat.selection.main.head, explicite);
  return ranger(completer(fausseApi(), usages)(contexte).options).map((o) => o.label);
};

test('after a dot, the most used first, then the order of the cards', () => {
  assert.deepEqual(ranges(`${DEBUT}ecran.|`), ['show', 'width', 'title', 'subtitle']);
  assert.deepEqual(ranges(`${DEBUT}Led.|`), ['BLUE', 'RED', 'GREEN', 'on', 'off']);
  // Not those of the class.
  assert.deepEqual(ranges(`${DEBUT}led.|`), ['on', 'off', 'RED', 'GREEN', 'BLUE']);
  assert.deepEqual(ranges('noms = []\nnoms.|').slice(0, 2), ['pop', 'append']);
  assert.deepEqual(ranges('from steami import |').slice(0, 2), ['tone', 'Screen']);
});

test('after import and from: steami, then the modules that most examples import', () => {
  const usages = { modules: { random: 30, steami: 20, steami_screen: 4 } };
  for (const code of ['import |', 'from |']) {
    assert.deepEqual(ranges(code, usages), ['steami', 'random', 'steami_screen'], code);
  }
});

test('the files of the project stay above the modules, in their order', () => {
  const fichiers = ['main', 'zebre', 'random', 'abri'].map((nom) => ({
    nom: `${nom}.py`,
    contenu: 'x = 1\n',
  }));
  const api = apiDuProjet(fausseApi(), fichiers, 'main.py');
  const usages = { modules: { steami: 20, random: 30, steami_screen: 4 } };
  const etat = etatEssai('import |');
  const { options } = completer(api, usages)(new CompletionContext(etat, 7, false));
  assert.deepEqual(
    ranger(options).map((o) => o.label),
    ['zebre', 'random', 'abri', 'steami', 'steami_screen'],
  );
});

test('begin goes down once the program has called it on this object', () => {
  const premier = (code) => ranges(DEBUT + code)[0];
  assert.equal(premier('distance.|'), 'begin');
  assert.equal(premier('distance.begin()\ndistance.|'), 'cm');
  assert.equal(ranges(`${DEBUT}distance.begin()\ndistance.|`).at(-1), 'begin');
  assert.equal(premier('def f():\n    distance.|\n\ndistance.begin()\n'), 'cm');
  assert.equal(premier('autre = Distance()\nautre.begin()\ndistance.|'), 'begin');
  // The one being written does not count.
  assert.equal(premier('distance.be|gin()'), 'begin');
});

test('cleUsages tells an object, a class, a module and a value of Python apart', () => {
  const cle = (valeur) => cleUsages(fausseApi(), valeur);
  assert.equal(cle({ genre: 'objet', module: 'steami', classe: 'Led' }), 'objet steami.Led');
  assert.equal(cle({ genre: 'classe', module: 'steami', classe: 'Led' }), 'classe steami.Led');
  assert.equal(cle({ genre: 'module', module: 'random' }), 'module random');
  assert.equal(cle(null), null);
});

// ---- After a dot, when the API file says nothing.

const enPlus = completer(completerApi(fausseApi()));
const apres = (texte, explicite = false) => {
  const etat = etatEssai(texte);
  const lu = enPlus(new CompletionContext(etat, etat.selection.main.head, explicite));
  return lu && ranger(lu.options).map((o) => o.label);
};

test('asyncio, aioble and bluetooth have their names after the dot', () => {
  assert.ok(apres('import asyncio\nasyncio.|').includes('run'));
  assert.ok(apres('import asyncio\nasyncio.|').includes('sleep_ms'));
  assert.ok(apres('import bluetooth\nbluetooth.|').includes('UUID'));
  const tache = 'import asyncio\nt = asyncio.create_task(f())\nt.|';
  assert.deepEqual(apres(tache), ['cancel', 'done']);
});

test('what a scan gives is known, through async with, async for and await', () => {
  const scan =
    'import aioble\nasync def f():\n    async with aioble.scan(5000) as scanner:\n' +
    '        async for r in scanner:\n            ';
  assert.ok(apres(`${scan}r.|`).includes('rssi'));
  assert.ok(apres(`${scan}r.name().|`).includes('startswith'));
  assert.ok(apres(`${scan}r.device.|`).includes('connect'));
  const lien = `${scan}lien = await r.device.connect()\n            `;
  assert.ok(apres(`${lien}lien.|`).includes('disconnect'));
  assert.ok(apres(`${lien}s = await lien.service(1)\n            s.|`).includes('characteristic'));
});

test('their names are offered after the dot only, and the modules with their import', () => {
  const vus = apres('x = a|', true);
  assert.ok(vus.includes('asyncio'));
  assert.ok(!apres('sca|')?.includes('scan'));
  assert.ok(!apres('import |').some((m) => m.includes('.')));
});

test('a name that nobody knows: the methods of Python, after two letters', () => {
  const f = 'def f(nom):\n    nom.';
  assert.equal(apres(`${f}|`), null);
  assert.equal(apres(`${f}s|`), null);
  assert.deepEqual([...apres(`${f}st|`)].sort(), ['startswith', 'strip']);
  assert.ok(apres(`${f}|`, true).includes('append'));
  assert.ok(apres(`def f():\n    return 1\nf().sp|`).includes('split'));
  for (const code of [
    'import outils\noutils.st|',
    'inconnu.st|',
    'x = 3\nx.st|',
    "'nom.st|'",
    'def g():\n    pass\ng.st|',
  ]) {
    assert.equal(apres(code, true), null, code);
  }
});

// ---- async, await, nonlocal, SystemExit, __name__, utime.

const IMPORTS_ASYNC = [
  'import asyncio\n',
  'import random, asyncio as a\n',
  'from asyncio import sleep\n',
  'from asyncio import *\n',
  'import aioble\n',
  'from aioble import scan\n',
  'import aioble.central\n',
  'from aioble.central import scan\n',
  'try:\n    import aioble\nexcept ImportError:\n    pass\n',
];
const aMot = (code, mot, explicite) => labels(code, explicite)?.includes(mot) ?? false;

// as is a word of Python: async comes one letter later.
test('async and await, once asyncio or aioble is imported', () => {
  for (const entete of IMPORTS_ASYNC) {
    assert.ok(aMot(`${entete}asy|`, 'async'), entete);
    assert.ok(aMot(`${entete}async def f():\n    aw|`, 'await'), entete);
    assert.ok(aMot(`${entete}async def f():\n    x = aw|`, 'await'), entete);
  }
  for (const entete of ['', 'import random\n', 'import asyncio_outils\n', '# import asyncio\n']) {
    for (const code of ['asy|', 'aw|', 'x = aw|', '|']) {
      for (const mot of ['async', 'await']) {
        assert.ok(!aMot(entete + code, mot, true), entete + code);
      }
    }
  }
});

test('async starts a statement, await a statement or a value', () => {
  const debut = 'import asyncio\nfrom steami import Led\nled = Led()\nasync def f(x):\n    ';
  for (const avant of ['', 'x = 1; ', 'if x: ']) assert.ok(aMot(`${debut}${avant}asy|`, 'async'));
  for (const avant of ['x = ', 'async ', 'print(']) {
    assert.ok(!aMot(`${debut}${avant}asy|`, 'async'), avant);
  }
  for (const avant of [
    'x = ',
    'x += ',
    'return ',
    'assert ',
    'if ',
    'if not ',
    'while x and ',
    'print(',
    'print(x, ',
    'led.on(',
    'x = [',
    'x = {1: ',
    'x = 1 + ',
    'async with ',
    'print(\n        ',
  ]) {
    assert.ok(aMot(`${debut}${avant}aw|`, 'await'), avant);
  }
  for (const avant of ['x ', 'if x ', 'print(x ', "x = 'a' ", 'x = f(1) ', 'async ']) {
    assert.ok(!aMot(`${debut}${avant}aw|`, 'await'), avant);
  }
});

test('SystemExit where an exception is caught or raised', () => {
  for (const code of ['raise Sys|', 'try:\n    pass\nexcept Sys|']) {
    assert.ok(aMot(code, 'SystemExit'), code);
  }
  for (const code of ['Sys|', 'x = Sys|']) assert.ok(!aMot(code, 'SystemExit'), code);
});

test('__name__ after if', () => {
  assert.ok(aMot('if __|', '__name__'));
  assert.ok(aMot('if |', '__name__', true));
  for (const code of ['__|', 'x = __|', 'if x == __|', 'while __|', 'print(__|']) {
    assert.ok(!aMot(code, '__name__'), code);
  }
});

test('nonlocal in a function inside another one, at the start of a statement', () => {
  for (const code of [
    'def f():\n    n = 0\n    def g():\n        no|',
    'def f():\n    class A:\n        def g(self):\n            no|',
    'def f():\n    def g():\n        if n: no|',
  ]) {
    assert.ok(aMot(code, 'nonlocal'), code);
  }
  for (const code of [
    'no|',
    'def f():\n    no|',
    'class A:\n    def g(self):\n        no|',
    'def f():\n    class A:\n        no|',
    'def f():\n    def g():\n        pass\n    no|',
    'def f():\n    def g():\n        x = no|',
  ]) {
    assert.ok(!aMot(code, 'nonlocal'), code);
  }
});

test('utime has the names of time, and is never offered', () => {
  const api = fausseApi();
  const { fonctions } = fausseApi().modules.random;
  const enMs = [['ms', null]];
  const modules = {
    ...api.modules,
    time: { ...api.modules.random, fonctions: { sleep: [['secs', null]], sleep_ms: enMs } },
  };
  const usages = { 'module time': { sleep_ms: 3 } };
  const noms = (code, dans = modules, explicite = true) => {
    const etat = etatEssai(code);
    const contexte = new CompletionContext(etat, etat.selection.main.head, explicite);
    const r = completer({ ...api, modules: dans }, usages)(contexte);
    return r && ranger(r.options);
  };
  const ecrits = (...demande) => noms(...demande)?.map((o) => o.label) ?? null;
  const attendus = noms('import time\ntime.|', modules, false);
  assert.deepEqual(
    attendus.map((o) => o.label),
    ['sleep_ms', 'sleep'],
  );
  assert.ok(attendus[1].phrase);
  for (const code of [
    'import utime\nutime.|',
    'import utime as u\nu.|',
    'import utime as time\ntime.|',
  ]) {
    assert.deepEqual(noms(code, modules, false), attendus, code);
  }
  assert.deepEqual(ecrits('from utime import |'), ['sleep_ms', 'sleep']);
  assert.ok(ecrits('from utime import *\nsl|').includes('sleep_ms'));
  for (const code of ['import |', 'from ut|', 'ut|', 'x = ut|']) {
    assert.ok(!(ecrits(code) ?? []).includes('utime'), code);
  }
  assert.ok(ecrits('import |').includes('time'));
  // A file of the project: utime.py is itself, and time.py does not change utime.
  const projet = { ...api.modules.random, source: 'projet', fonctions };
  assert.deepEqual(ecrits('import utime\nutime.|', { ...modules, utime: projet }), ['randint']);
  assert.equal(ecrits('import utime\nutime.|', { ...modules, time: projet }, false), null);
});

const ROBOT = `class Robot:
    MAX = 3

    def __init__(self, nom):
        self.nom = nom
        self._cache = None

    def avancer(self, vitesse=5):
        pass

    def _interne(self):
        pass

`;

test('an object of a class of the program has its names', () => {
  assert.deepEqual(labels(`${ROBOT}r = Robot('a')\nr.|`), ['avancer', 'nom', 'MAX']);
});

test('a class of the program: where its object is made, and how it is followed', () => {
  const noms = ['avancer', 'nom', 'MAX'];
  for (const suite of [
    "def f():\n    r = Robot('a')\n    r.|",
    'r = None\nr = Robot("a")\nr.|',
    'r = Robot("a")\ns = r\ns.|',
    'Robot("a").|',
    'with_ = [Robot("a"), Robot("b")]\nfor r in with_:\n    r.|',
    'def creer():\n    r = Robot("a")\n    return r\n\nr = creer()\nr.|',
    'class Jeu:\n    def __init__(self):\n        self.robot = Robot("a")\n\n    def jouer(self):\n        self.robot.|',
    'class Jeu:\n    def __init__(self):\n        self.robot = None\n        self.robot = Robot("a")\n\nj = Jeu()\nj.robot.|',
    'class Jeu:\n    def robot(self):\n        return Robot("a")\n\nj = Jeu()\nj.robot().|',
    'class Jeu:\n    @property\n    def robot(self):\n        return Robot("a")\n\nj = Jeu()\nj.robot.|',
    'async def creer():\n    return Robot("a")\n\nasync def f():\n    r = await creer()\n    r.|',
  ]) {
    assert.deepEqual(labels(ROBOT + suite), noms, suite);
    assert.deepEqual(labels(ROBOT + suite, true), noms, suite);
  }
});

test('a class of the program has the names of those above it', () => {
  const petit = `${ROBOT}class Petit(Robot):\n    def sauter(self):\n        self.saut = 1\n\n`;
  assert.deepEqual(labels(`${petit}p = Petit('a')\np.|`), [
    'avancer',
    'sauter',
    'nom',
    'saut',
    'MAX',
  ]);
  const led = 'from steami import Led\nclass MaLed(Led):\n    def alterner(self):\n        ';
  assert.deepEqual(labels(`${led}pass\nm = MaLed()\nm.|`), [
    'alterner',
    'on',
    'off',
    'RED',
    'GREEN',
    'BLUE',
  ]);
  // What nobody knows above it takes nothing away, nor a circle.
  const perdu = 'class A(Inconnue, metaclass=M):\n    def un(self):\n        pass\n\n';
  assert.deepEqual(labels(`${perdu}a = A()\na.|`), ['un']);
  assert.deepEqual(labels('class A(B):\n    x = 1\nclass B(A):\n    y = 1\nB().|'), ['x', 'y']);
});

test('self has the private names too, whatever its name', () => {
  const tous = ['avancer', '_interne', 'nom', '_cache', 'MAX'];
  assert.deepEqual(labels(`${ROBOT}    def autre(self):\n        self.|`), [
    'avancer',
    '_interne',
    'autre',
    ...tous.slice(2),
  ]);
  const moi = `${ROBOT}    @property\n    def autre(moi, r):\n        `;
  assert.ok(labels(`${moi}moi.|`).includes('_cache'));
  assert.deepEqual(labels(`${moi}moi._|`), labels(`${moi}moi.|`));
  // Not another object of the class, nor a name that is self no more.
  assert.ok(!labels(`${moi}q = Robot('a')\n        q.|`).includes('_cache'));
  assert.equal(labels(`${moi}r.|`), null);
  assert.equal(labels(`${moi}moi = f()\n        moi.|`), null);
  // In a function inside of the method, but not in a static one.
  assert.ok(labels(`${moi}def f():\n            moi.|`).includes('_cache'));
  assert.equal(labels(`${ROBOT}    @staticmethod\n    def autre(a):\n        a.|`), null);
  assert.equal(labels('def f(self):\n    self.|'), null);
});

test('the class itself has its methods and its constants only', () => {
  assert.deepEqual(labels(`${ROBOT}Robot.|`), ['MAX', 'avancer']);
  const cls = `${ROBOT}    @classmethod\n    def creer(cls):\n        cls.|`;
  assert.deepEqual(labels(cls), ['MAX', 'avancer', '_interne', 'creer']);
});

test('an object that may be of two classes has nothing, not even the methods of a text', () => {
  const deux = `${ROBOT}class Autre:\n    def un(self):\n        pass\n\n`;
  for (const suite of [
    'r = Robot("a")\nr = Autre()\nr.|',
    'class J:\n    def f(self, a):\n        self.r = Robot("a")\n        self.r = Autre()\n        self.r.|',
    'def f(a):\n    if a:\n        return Robot("a")\n    return Autre()\nr = f(1)\nr.|',
    'class J:\n    def __init__(self):\n        self.r = Robot("a")\n\nj = J()\nj.r = f()\nj.r.|',
  ]) {
    assert.equal(labels(deux + suite), null, suite);
  }
  assert.equal(labels(`${deux}r = Robot("a")\nr = Autre()\nr.|`, true), null);
  assert.equal(
    labels(
      `${deux}class J:\n    def f(self):\n        self.r = Robot("a")\n        self.r = Autre()\n        self.r.|`,
      true,
    ),
    null,
  );
  // An empty class is known too.
  assert.equal(labels('class Vide:\n    pass\nv = Vide()\nv.|', true), null);
});

test('what an attribute is given is followed', () => {
  const jeu = (valeurs, fin) =>
    `from steami import Led\nclass Jeu:\n    def __init__(self, x):\n${valeurs
      .map((v) => `        ${v}\n`)
      .join('')}\n    def f(self):\n        ${fin}`;
  assert.deepEqual(labels(jeu(['self.led = Led()'], 'self.led.|')), [
    'on',
    'off',
    'RED',
    'GREEN',
    'BLUE',
  ]);
  assert.ok(labels(jeu(['self.a, self.b = 1, "a"'], 'self.b.|')).includes('upper'));
  assert.ok(labels(jeu(['self.a = self.b = []'], 'self.a.|')).includes('append'));
  assert.equal(labels(jeu(['self.a = x'], 'self.a.|')), null);
  assert.equal(labels(jeu(['self.a = Led()', 'self.a, self.b = x'], 'self.a.|')), null);
  assert.equal(labels(jeu(['self.a = self.b', 'self.b = self.a'], 'self.a.|')), null);
});

test('a program being written still gives the names of its classes', () => {
  for (const fin of [
    'r = Robot("a")\nr.|\nprint(r.nom',
    'r = Robot("a"\nif r.|\nx = 3',
    'r = Robot("a")\nprint(r.|',
    'r = Robot("a")\nfor i in range(r.|\n    pass',
    'r = Robot("a")\nwhile r.av|',
    'class Autre(\n\nr = Robot("a")\nr.|',
    'def f(\n\nr = Robot("a")\nr.|',
    'r = Robot("a")\nx = = 3\nr.|',
  ]) {
    assert.ok(labels(ROBOT + fin)?.includes('avancer'), fin);
  }
  const debut = 'class A:\n    def __init__(self):\n        self.vitesse = 3\n\n    def f(self):\n';
  for (const fin of [
    '        self.|\n        self.b = 3\n',
    '        self.b = self.|\n\n    def g(self):\n        pass\n',
    '        if self.|\n            pass\n',
    '        print(self.|\n\n    def g(self):\n        pass\n',
    '        x = [self.|\n        y = 3\n',
    '        pass\n\n    def g(self\n        self.|',
    '        pass\n\n    def (self):\n        self.|',
  ]) {
    const lus = labels(debut + fin);
    assert.ok(lus?.includes('vitesse') && !lus.includes(''), fin);
  }
});

test('an object of the program is a variable, and its method takes what it says', () => {
  const r = `${ROBOT}    def stop(self):\n        pass\n\nr = Robot('a')\n`;
  assert.equal(accepter(`${r}r.av|`, 'avancer'), 'r.avancer(|)');
  assert.equal(accepter(`${r}r.st|`, 'stop'), 'r.stop()|');
});

test('what may be several objects has nothing, not even with Ctrl+Space', () => {
  const debut =
    'from steami import Led, Pad\nclass A:\n    def un(self):\n        pass\n\n' +
    'class B:\n    def deux(self):\n        pass\n\n';
  for (const suite of [
    'r = A() if k else B()\nr.|',
    'r = A() or Led()\nr.|',
    'r = None\nr = A() if k else B()\nr.|',
    'for r in [A(), B()]:\n    r.|',
    'for r in [Led(), A()]:\n    r.|',
    'm = [A()]\nm.append(B())\nm[0].|',
    'def f(k):\n    if k:\n        return A()\n    return B()\n\nf(1).|',
    'def f():\n    return Led()\n\nr = f()\nr.|',
    'class A:\n    pass\n\nr = A()\nr.|',
    'C = A if k else Pad\nr = C()\nr.|',
    'with A() as r:\n    r.|',
    'class C(A, B):\n    def f(self):\n        super().|',
    'class C:\n    def f(self):\n        super().|',
    'class C(Inconnue):\n    def f(self):\n        super().|',
  ]) {
    assert.equal(labels(debut + suite), null, suite);
    assert.equal(labels(debut + suite, true), null, suite);
  }
  // It may be a text.
  for (const suite of ['r = A()\nr = f()\nr.|', 'r = A()\nr = "a"\nr.|']) {
    assert.ok(labels(debut + suite, true).includes('upper'), suite);
  }
});

test('super() has the names of the only class above', () => {
  const petit = (dessus) => `class Petit(${dessus}):\n    def f(self):\n        super().|`;
  assert.deepEqual(labels(ROBOT + petit('Robot')), ['avancer', 'nom', 'MAX']);
  assert.ok(labels(`from steami import Led\n${petit('Led')}`).includes('on'));
});

test('with gives what __enter__ gives', () => {
  const entrer = `${ROBOT}    def __enter__(self):\n        return self\n\n`;
  assert.deepEqual(labels(`${entrer}with Robot('a') as r:\n    r.|`), ['avancer', 'nom', 'MAX']);
});

test('the elements of a list that an object holds', () => {
  const jeu = (avant, fin) =>
    `${ROBOT}class Jeu:\n    def __init__(self):\n        ${avant}\n\n    def f(self):\n        ${fin}`;
  const noms = ['avancer', 'nom', 'MAX'];
  const boucle = 'for e in self.l:\n            e.|';
  assert.deepEqual(labels(jeu("self.l = [Robot('a')]", boucle)), noms);
  assert.deepEqual(labels(jeu("self.l = [Robot('a')]", 'self.l[0].|')), noms);
  assert.deepEqual(
    labels(jeu('self.l = []', `self.l.append(Robot('a'))\n        ${boucle}`)),
    noms,
  );
  assert.deepEqual(
    labels(jeu('self.l = {}', "self.l['a'] = Robot('a')\n        self.l['a'].|")),
    noms,
  );
  assert.ok(labels(jeu('self.l = []', 'self.l.ap|')).includes('append'));
  // Another one may be put in it.
  for (const ajout of ['self.l.append(x)', 'remplir(self.l)', 'm = self.l', 'x.l.append(3)']) {
    assert.equal(labels(jeu("self.l = [Robot('a')]", `${ajout}\n        ${boucle}`)), null, ajout);
  }
});

test('self has all that the methods give it, however it is written', () => {
  for (const [ligne, noms] of [
    ['(self.a, self.b) = 1, 2', ['a', 'b']],
    ['[self.a, (self.b, c)] = x', ['a', 'b']],
    ['for self.a in range(3):\n            pass', ['a']],
    ['for i, self.a in x:\n            pass', ['a']],
    ['with open("f") as self.a:\n            pass', ['a']],
    ['with open("f") as g, open("h") as self.a:\n            pass', ['a']],
    ['self.a += 1', ['a']],
    ['self.a: int = 3', ['a']],
    ['self.a = self.b = 3', ['a', 'b']],
  ]) {
    const classe = `class Jeu:\n    def __init__(self):\n        ${ligne}\n`;
    const methode = `${classe}\n    def f(self):\n        self.|`;
    assert.deepEqual(labels(methode), ['f', ...noms], ligne);
    assert.deepEqual(labels(`${classe}\nj = Jeu()\nj.|`), noms, ligne);
    assert.deepEqual(moduleDuFichier(classe).classes.Jeu.proprietes, noms, ligne);
  }
  // What is written in the block of the with still knows self.
  const avec =
    'class Jeu:\n    def f(self):\n        with open("f") as self.a:\n            self.|';
  assert.deepEqual(labels(avec), ['f', 'a']);
});
