// The values that a parameter expects, in the list of the completion.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CompletionContext } from '@codemirror/autocomplete';
import { completer, dejaEcrit, insertion } from './completion.mjs';
import { etatEssai } from './etatEssai.mjs';
import { fausseApiTypee } from './fausseApi.mjs';
import { apiSans } from './modele.mjs';
import { typeDuParametre } from './types.mjs';

const API = fausseApiTypee();
const DEBUT =
  'from steami import Buttons, Gesture, Led, Pad, Radio, Screen\n' +
  'boutons = Buttons()\ngeste = Gesture()\nled = Led()\necran = Screen()\nradio = Radio()\n';
const COULEURS = 'RED GREEN BLUE YELLOW WHITE LIGHT GRAY DARK BLACK'.split(' ');
const LEDS = ['Led.RED', 'Led.GREEN', 'Led.BLUE'];
const POSITIONS = 'CENTER N S E W NE NW SE SW'.split(' ');
const VISAGES = 'happy sad surprised sleeping angry love skull'.split(' ');
const BOUTONS = 'A B MENU UP DOWN LEFT RIGHT'.split(' ');
const cites = (noms) => noms.map((n) => `'${n}'`);

function proposer(texte, explicite = false, api = API) {
  const etat = etatEssai(texte);
  const { head } = etat.selection.main;
  const resultat = completer(api)(new CompletionContext(etat, head, explicite));
  if (!resultat) return null;
  // As CodeMirror shows them (filterStrict).
  const mot = etat.sliceDoc(resultat.from, head);
  const note = (o) =>
    (o.label.startsWith(mot) ? 0 : -200) - (o.label === mot ? 0 : 100) + (o.boost ?? 0);
  return resultat.options
    .filter((o) => o.label.toLowerCase().startsWith(mot.toLowerCase()))
    .sort((a, b) => note(b) - note(a) || (a.sortText < b.sortText ? -1 : 1));
}
const labels = (...args) => proposer(...args)?.map((o) => o.label) ?? null;
const premiers = (n, ...args) => labels(...args)?.slice(0, n) ?? null;

// The program after the choice, with the cursor.
function accepter(texte, label, api) {
  const etat = etatEssai(texte);
  const { head } = etat.selection.main;
  const option = proposer(texte, true, api)?.find((o) => o.label === label);
  assert.ok(option, `${label} in ${texte}`);
  const { from } = completer(api ?? API)(new CompletionContext(etat, head, true));
  const suite = etat.update(insertion(etat, option, from, head)).state;
  const doc = suite.doc.toString();
  const ici = suite.selection.main.head;
  return `${doc.slice(0, ici)}|${doc.slice(ici)}`;
}

test('typeDuParametre: by method, by class, for the creation', () => {
  const typeDe = (cible, parametre) => typeDuParametre(API, cible, parametre)?.nom ?? null;
  const led = { module: 'steami', classe: 'Led', nom: 'on' };
  assert.equal(typeDe(led, 'color'), 'LedColor');
  assert.equal(typeDe(led, 'constructor'), null);
  assert.equal(typeDe({ ...led, nom: 'toString' }, 'color'), null);
  assert.equal(typeDe({ module: 'steami', classe: 'Pad' }, 'pad'), 'PadNumber');
  assert.equal(typeDe({ module: 'steami', nom: 'tone' }, 'frequency'), 'nombre');
  const ecran = { module: 'steami_screen', classe: 'Screen', nom: 'rect' };
  assert.equal(typeDe(ecran, 'color'), 'ScreenColor');
  assert.equal(typeDe(ecran, 'fill'), 'bool');
  assert.equal(typeDe({ ...ecran, nom: 'text' }, 'text'), null);
  assert.equal(typeDe({ ...ecran, nom: undefined }, 'color'), null);
  assert.equal(typeDe({ module: 'random', classe: null, nom: 'randint' }, 'a'), null);
});

test('an API file without types: no value, and everything else works', () => {
  const api = fausseApiTypee();
  delete api.types;
  for (const { classes } of Object.values(api.modules)) {
    for (const c of Object.values(classes)) delete c.types;
  }
  assert.equal(proposer(`${DEBUT}led.on(|)`, false, api), null);
  assert.equal(proposer(`${DEBUT}if geste.read() == |`, false, api), null);
  assert.ok(labels(`${DEBUT}led.on(|)`, true, api).includes('led'));
  assert.equal(labels(`${DEBUT}nom = 'a'\nnom.|`, false, api)[0], 'upper');
});

test('a required or named parameter opens the list, its values first', () => {
  for (const [code, attendues] of Object.entries({
    'led.on(|': LEDS,
    'led.on(|)': LEDS,
    'led.toggle(|)': LEDS,
    'led.off(color=|)': LEDS,
    "ecran.title('a', color=|": COULEURS,
    "ecran.title('a', color= |)": COULEURS,
    "ecran.title('a', color=\n    |)": COULEURS,
    "ecran.title('a', color=|\necran.show()\n": COULEURS,
    "ecran.subtitle('a', 'b', color=|)": COULEURS,
    "ecran.text('a', color=|, at='N')": COULEURS,
    "ecran.text('a', at=|)": cites(POSITIONS),
    'ecran.value(3, at=|)': cites(POSITIONS),
    'ecran.face(|)': cites(VISAGES),
    'if boutons.is_pressed(|': cites(BOUTONS),
    'boutons.was_pressed(|)': cites(BOUTONS),
    'boutons.was_released(|)': cites(BOUTONS),
    'boutons.get_presses(|)': cites(BOUTONS),
    'Pad(|)': ['PAD_P24', 'PAD_P25', 'PAD_P28', 'PAD_P29'],
    "ecran.text('a', at='|": POSITIONS,
    "ecran.face('|)": VISAGES,
    'boutons.is_pressed("|")': BOUTONS,
    'while True:\n    led.on(|': LEDS,
  })) {
    assert.deepEqual(premiers(attendues.length, DEBUT + code), attendues, code);
  }
});

test('a type with values, or a type of Python: the values', () => {
  assert.equal(proposer(`${DEBUT}geste.name(|)`), null);
  for (const formes of [
    ['GestureName', 'str'],
    ['str', 'GestureName'],
  ]) {
    const api = fausseApiTypee();
    api.modules.steami.classes.Gesture.types.name.parametres.direction = formes;
    assert.deepEqual(labels(`${DEBUT}geste.name(|)`, false, api).slice(0, 7), GESTES);
  }
});

test('a type with values, or an object: the list waits, the values come first', () => {
  const api = fausseApiTypee();
  api.modules.steami.classes.Pad.types.__init__.parametres.pad = ['steami.Led', 'str', 'PadNumber'];
  const code = 'from steami import Pad\npad = Pad(|)';
  assert.equal(labels(code, false, api), null);
  assert.notEqual(labels(code, false), null);
  assert.deepEqual(labels(code, true, api), labels(code, true));
});

test('a number that may be left out: its name first, with what to write', () => {
  const code = `${DEBUT}delai = 500\nboutons.wait_for_press(|)`;
  assert.deepEqual(premiers(2, code, true), ['timeout_ms=', 'delai']);
  assert.equal(premiers(1, code.replace('(|', '(timeout_ms=|'), true)[0], 'delai');
  const phrase = (texte) => proposer(texte, true).find((o) => /=$/.test(o.label)).phrase;
  assert.equal(phrase(code), 'Facultatif : un nombre.');
  assert.equal(phrase(`${DEBUT}led.off(|)`), 'Facultatif : Led.RED, Led.GREEN ou Led.BLUE.');
  assert.equal(phrase(`${DEBUT}ecran.title('a', |)`), 'Facultatif : GRAY par défaut.');
});

test('opened by itself: the values, then the variables; everything with a letter or Ctrl+Space', () => {
  const avant = `${DEBUT}import steami as s\nfrom steami_screen import BLUE\nx = 1\ndef f(y):\n    `;
  const variables = ['boutons', 'ecran', 'geste', 'led', 'radio', 'x', 'y'];
  assert.deepEqual(labels(`${avant}led.on(|)`).slice(0, 3), LEDS);
  assert.deepEqual(labels(`${avant}led.on(|)`).slice(3).sort(), variables);
  const tout = labels(`${avant}led.on(|)`, true);
  for (const nom of [...variables, 'Led', 'f', 's', 'BLUE', 'print', 'not', 'True']) {
    assert.ok(tout.includes(nom), nom);
  }
  // No word of Python that cannot start a value.
  for (const mot of ['and', 'else', 'for', 'if']) assert.ok(!tout.includes(mot), mot);
  const lettre = labels(`${avant}led.on(L|)`);
  assert.deepEqual(lettre.slice(0, 3), LEDS);
  for (const nom of ['Led', 'led', 'len', 'lambda']) assert.ok(lettre.includes(nom), nom);
});

test('an optional parameter given by position waits for two letters, or Ctrl+Space', () => {
  for (const code of ["ecran.title('a', |)", 'led.off(|)', "ecran.text('a', '|"]) {
    assert.equal(proposer(DEBUT + code), null, code);
  }
  assert.equal(proposer(`${DEBUT}ecran.title('a', r|)`), null);
  assert.equal(labels(`${DEBUT}ecran.title('a', re|)`)[0], 'RED');
  assert.deepEqual(premiers(9, `${DEBUT}ecran.title('a', |)`, true), COULEURS);
  assert.ok(labels(`${DEBUT}ecran.title('a', |)`, true).includes('color='));
  assert.deepEqual(labels(`${DEBUT}ecran.text('a', 'ce|`), ['CENTER']);
});

test('the list that is open follows the letters, as it was asked', () => {
  const suivre = (code, lettre, explicite) => {
    const etat = etatEssai(DEBUT + code);
    const { head } = etat.selection.main;
    const ouverte = completer(API)(new CompletionContext(etat, head, explicite));
    const { state } = etat.update({
      changes: { from: head, insert: lettre },
      selection: { anchor: head + lettre.length },
    });
    const contexte = new CompletionContext(state, head + lettre.length, false);
    return ouverte.update(ouverte, ouverte.from, contexte.pos, contexte);
  };
  const premier = (r) => r?.options[0].label;
  assert.equal(premier(suivre("ecran.title('a', color=|)", 'g', false)), 'GREEN');
  assert.equal(premier(suivre("ecran.title('a', |)", 'g', true)), 'GREEN');
  // Out of the value.
  assert.equal(suivre('led.on(|)', ')', false), null);
  assert.equal(suivre('ecran.face(|)', "'", false), null);
});

test('True and False come first, and never by themselves', () => {
  for (const code of ['ecran.rect(1, fill=|)', 'ecran.face(x, compact=|)', 'radio.listen(on=|)']) {
    assert.equal(proposer(DEBUT + code), null, code);
    assert.deepEqual(premiers(2, DEBUT + code, true), ['True', 'False'], code);
  }
  assert.deepEqual(labels(`${DEBUT}ecran.rect(1, fill=tr|)`), ['True']);
  assert.equal(labels(`${DEBUT}ecran.rect(1, fill=|)`, true).filter((l) => l === 'True').length, 1);
});

test('the case does not count, and a name typed whole stays first', () => {
  assert.equal(labels(`${DEBUT}resultat = 1\necran.title('a', color=re|)`)[0], 'RED');
  assert.equal(labels(`${DEBUT}ecran.title('a', color=r|)`)[0], 'RED');
  assert.equal(labels(`${DEBUT}re = 1\necran.title('a', color=re|)`)[0], 're');
  assert.equal(labels(`${DEBUT}led.on(Led|)`)[0], 'Led');
  assert.deepEqual(labels(`${DEBUT}ecran.face("HA|")`), ['happy']);
  // One letter that starts no value.
  assert.equal(proposer(`${DEBUT}ecran.title('a', color=x|)`), null);
});

test('in a text: its quotes are kept, and the open one is closed', () => {
  for (const [avant, label, apres] of [
    ["ecran.text('a', at='C|')", 'CENTER', "ecran.text('a', at='CENTER'|)"],
    ["ecran.text('a', at='C|", 'CENTER', "ecran.text('a', at='CENTER'|"],
    ['ecran.face("ha|")', 'happy', 'ecran.face("happy"|)'],
    ['ecran.face("ha|)', 'happy', 'ecran.face("happy"|)'],
    ['ecran.face("|happy")', 'sad', 'ecran.face("sad"|)'],
    ["ecran.text('a', at='N|, color=x)", 'NE', "ecran.text('a', at='NE'|, color=x)"],
    ['ecran.face(|)', "'happy'", "ecran.face('happy'|)"],
  ]) {
    assert.equal(accepter(DEBUT + avant, label), DEBUT + apres, avant);
  }
  for (const code of [
    "ecran.text('C|')",
    "ecran.text('a', at='C|, color='x')",
    "ecran.text('a', at='C' 'N|')",
    "ecran.text('a', at='C' + 'N|')",
    "ecran.text('a', at=f'C|')",
    "ecran.text('a', at='''C|''')",
    "ecran.text('a', at=str('C|'))",
    "ecran.text('a', at='N'|)",
    "ecran.text('a', at=|'N')",
    "ecran.text('a', at='en haut|')",
    "ecran.title('a', color='R|')",
    "print('ha|')",
    "# ecran.face('ha|",
  ]) {
    assert.equal(proposer(DEBUT + code), null, code);
    if (!code.includes('=|')) assert.equal(proposer(DEBUT + code, true), null, code);
  }
});

test('nothing more in an expression, or when the parameter is not known', () => {
  const sans = (code) => {
    const vus = labels(DEBUT + code, true) ?? [];
    assert.ok(![...LEDS, ...COULEURS].some((v) => vus.includes(v)), code);
    assert.equal(proposer(DEBUT + code), null, code);
  };
  for (const code of [
    "ecran.title('a', color=[|])",
    "ecran.title('a', color=1 + |)",
    "ecran.title('a', color=x if c else |)",
    "ecran.title('a', color=(|))",
    "ecran.title('a', color=-|)",
    "ecran.title('a' |)",
    'ecran.title(|)',
    "ecran.title(color=1, text='a', |)",
    "ecran.title('a', RED, |)",
    'led.on(Led.RED, |)',
    'led.on(|, color=x)',
    'led.on(*|)',
    'led.on(*x, |)',
    'led.on(|led)',
    'Led.on(|)',
    'led.on(x for x in |)',
    'inconnu.on(|)',
    'class Pad(|)',
    'def on(|)',
  ]) {
    sans(code);
  }
});

test('a value follows the names of the program', () => {
  const led = (imports, code, attendu) => {
    const programme = `${imports}\n${code}`;
    assert.equal(labels(programme)[0], attendu, programme);
    // Nothing to import.
    assert.equal(accepter(programme, attendu), programme.replace('|', `${attendu}|`));
  };
  led('import steami as s', 's.Led().on(|)', 's.Led.RED');
  led('from steami import Led as L', 'L().on(|)', 'L.RED');
  led('from steami import *', 'Led().on(|)', 'Led.RED');
  led('from steami import Led\nfrom steami_screen import RED as R', 'Led().on(|)', 'Led.RED');
  const couleur = (imports) =>
    labels(`from steami import Screen\n${imports}\nScreen().title('a', color=|)`);
  assert.equal(couleur('from steami_screen import RED as R')[0], 'R');
  assert.equal(couleur('import steami_screen')[0], 'steami_screen.RED');
  assert.equal(couleur('import steami_screen as e\nfrom steami_screen import RED')[0], 'RED');
  // Taken by something else: still a name of the program, no more a colour.
  const prise = couleur('RED = 3');
  assert.equal(prise[0], 'GREEN');
  assert.equal(prise.filter((l) => l === 'RED').length, 1);
  assert.equal(prise.indexOf('RED') > prise.indexOf('BLACK'), true);
  const fonction = labels(`${DEBUT}def f(GREEN):\n    ecran.title('a', color=|)`);
  assert.deepEqual(fonction.slice(0, 2), ['RED', 'BLUE']);
});

test('a module hidden by a file of the project offers nothing', () => {
  const sans = (fichier) => apiSans(API, [fichier]);
  const code = `${DEBUT}ecran.title('a', color=|)`;
  assert.equal(proposer(code, false, sans('steami_screen.py')), null);
  assert.ok(!labels(code, true, sans('steami_screen.py')).includes('RED'));
  assert.equal(proposer(code, false, sans('steami.py')), null);
});

test('choosing a name that is not imported imports it, as « Insérer » does', () => {
  const titre = "ecran.title('a', color=|)";
  const fait = "ecran.title('a', color=RED|)";
  const ecran = 'ecran = Screen()\n';
  for (const [avant, apres] of [
    [
      `from steami import Screen\nfrom steami_screen import BLUE\n\n${ecran}`,
      `from steami import Screen\nfrom steami_screen import BLUE, RED\n\n${ecran}`,
    ],
    [
      `from steami_screen import (\n    BLUE,\n)\nfrom steami import Screen\n${ecran}`,
      `from steami_screen import (\n    BLUE,\n    RED,\n)\nfrom steami import Screen\n${ecran}`,
    ],
    [
      `# Titre\nfrom steami import Screen\n\n${ecran}`,
      `# Titre\nfrom steami import Screen\nfrom steami_screen import RED\n\n${ecran}`,
    ],
    [
      `from steami import Screen\n${ecran}`,
      `from steami import Screen\nfrom steami_screen import RED\n\n${ecran}`,
    ],
    [
      `"""Un titre\nsur deux lignes."""\nimport steami\n${ecran.replace('S', 'steami.S')}`,
      `"""Un titre\nsur deux lignes."""\nimport steami\nfrom steami_screen import RED\n\n${ecran.replace('S', 'steami.S')}`,
    ],
  ]) {
    assert.equal(accepter(avant + titre, 'RED'), apres + fait, avant);
    const bloc = 'def f():\n    while True:\n        ';
    assert.equal(accepter(avant + bloc + titre, 'RED'), apres + bloc + fait, avant);
  }
  const rangs = 'from steami import Led as L, Pad\nPad(|)\n';
  assert.equal(
    accepter(rangs, 'PAD_P24'),
    'from steami import Led as L, Pad, PAD_P24\nPad(PAD_P24|)\n',
  );
  for (const imports of ['from steami_screen import RED', 'from steami_screen import *']) {
    const programme = `${DEBUT}${imports}\n`;
    assert.equal(accepter(programme + titre, 'RED'), programme + fait);
  }
});

test('the import goes above the statement, also in a program not finished', () => {
  const imports = 'from steami import Screen\n';
  const ajoute = `${imports}from steami_screen import RED\n\n`;
  const corps = 'ecran = Screen()\n';
  for (const [code, fini] of [
    ["ecran.title('a', color=|", "ecran.title('a', color=RED|"],
    ["ecran.title('a', color=re|\nx = = 3\n", "ecran.title('a', color=RED|\nx = = 3\n"],
    ["ecran.title('a', color=|)\nfor i in\n", "ecran.title('a', color=RED|)\nfor i in\n"],
    // This import comes too late.
    [
      "ecran.title('a', color=|)\nfrom steami_screen import BLUE\n",
      "ecran.title('a', color=RED|)\nfrom steami_screen import BLUE\n",
    ],
  ]) {
    assert.equal(accepter(imports + corps + code, 'RED'), ajoute + corps + fini, code);
  }
});

test('a name that an unknown import * may give keeps its meaning', () => {
  const debut = 'from couleurs import *\nfrom steami import Screen\necran = Screen()\n';
  const vus = (code, fin = '') => labels(`${debut}${code}ecran.title('a', color=|)${fin}`);
  assert.equal(vus('print(RED)\n')[0], 'GREEN');
  assert.equal(vus('', '\nprint(RED)\n')[0], 'GREEN');
  assert.ok(!vus('def f():\n    return RED\n').includes('RED'));
  // Read nowhere else, not even when it is typed whole here.
  assert.equal(vus('')[0], 'RED');
  assert.equal(labels(`${debut}ecran.title('a', color=RED|)`)[0], 'RED');
  // A known module does not give it, and a name already imported is the colour.
  const connu = `from steami import *\necran = Screen()\nprint(RED)\necran.title('a', color=|)`;
  assert.equal(labels(connu)[0], 'RED');
  assert.equal(vus('from steami_screen import RED\nprint(RED)\n')[0], 'RED');
  // The class of a constant too.
  const led = 'from couleurs import *\nimport steami\nprint(Led)\nsteami.Led().on(|)';
  assert.equal(labels(led)[0], 'steami.Led.RED');
});

test('a name imported below only: again above, but not in a function', () => {
  const debut = 'from steami import Screen\necran = Screen()\n';
  const ajoute = 'from steami import Screen\nfrom steami_screen import RED\n\necran = Screen()\n';
  const titre = (valeur) => `ecran.title('a', color=${valeur})\n`;
  const seul = 'from steami_screen import RED';
  assert.equal(accepter(debut + titre('|') + seul, 'RED'), ajoute + titre('RED|') + seul);
  // This one gives another Screen too.
  const etoile = (haut, valeur) =>
    `import steami\n${haut}ecran = steami.Screen()\n${titre(valeur)}from steami_screen import *\n`;
  const ligne = 'from steami_screen import RED\n\n';
  assert.equal(accepter(etoile('', '|'), 'RED'), etoile(ligne, 'RED|'));
  const boucle = `while True:\n    ${titre('|')}`;
  const fin = 'from steami_screen import RED\n';
  assert.equal(accepter(debut + boucle + fin, 'RED'), ajoute + boucle.replace('|', 'RED|') + fin);
  for (const imports of ['from steami_screen import RED as R\n', 'import steami_screen as e\n']) {
    const programme = debut + titre('|') + imports;
    assert.equal(accepter(programme, 'RED'), ajoute + titre('RED|') + imports);
  }
  // A function runs later.
  const fonction = `${debut}def f():\n    ${titre('|')}${fin}`;
  assert.equal(accepter(fonction, 'RED'), fonction.replace('|', 'RED|'));
  // Above, and again below.
  const deux = `${fin}${debut}${titre('|')}${fin}`;
  assert.equal(accepter(deux, 'RED'), deux.replace('|', 'RED|'));
  assert.equal(labels(`${debut}${titre('|')}RED = 3\n`)[0], 'GREEN');
});

test('dejaEcrit: a value typed whole, but not one to import', () => {
  const deja = (code, label) => {
    const option = proposer(code, true).find((o) => o.label === label);
    return dejaEcrit(etatEssai(code), option);
  };
  const titre = `${DEBUT}ecran.title('a', color=RED|)`;
  assert.ok(!deja(titre, 'RED'));
  assert.ok(deja(`from steami_screen import RED\n${titre}`, 'RED'));
  // The cursor goes out of the text.
  assert.ok(!deja(`${DEBUT}ecran.face('sad|')`, 'sad'));
});

test('Enter in a list of values chooses, whole name or not', () => {
  const passe = (code, label) => {
    const option = proposer(DEBUT + code).find((o) => o.label === label);
    return dejaEcrit(etatEssai(DEBUT + code), option, { entree: true });
  };
  assert.ok(!passe("ecran.title('a', color=|)", 'RED'));
  assert.ok(!passe("ecran.title('a', color=RED|)", 'RED'));
  assert.ok(!passe("ecran.face('sad|')", 'sad'));
  // Not one of the values: the name of something known, as elsewhere.
  assert.ok(passe("def teinte():\n    pass\necran.title('a', color=teinte|)", 'teinte'));
});

test('each value has its sentence, when there is one', () => {
  const phrase = (code, label) => proposer(DEBUT + code).find((o) => o.label === label).phrase;
  assert.equal(phrase("ecran.title('a', color=|)", 'RED'), 'Rouge.');
  assert.equal(phrase("ecran.text('a', at=|)", "'N'"), 'En haut.');
  assert.equal(phrase("ecran.face('|')", 'happy'), 'Content.');
});

test('after on(|) and color=, the list may open again', () => {
  const suite = (code, label) => {
    const etat = etatEssai(DEBUT + code);
    const { head } = etat.selection.main;
    const { from, options } = completer(API)(new CompletionContext(etat, head, true));
    return insertion(
      etat,
      options.find((o) => o.label === label),
      from,
      head,
    ).suite;
  };
  assert.ok(suite('led.|', 'on'));
  assert.ok(suite('led.|()', 'on'));
  assert.ok(suite("ecran.title('a', co|)", 'color='));
  assert.ok(!suite("ecran.title('a', co|=3)", 'color='));
  assert.ok(!suite('led.|(Led.RED)', 'on'));
  assert.ok(!suite('geste.|', 'read'));
  assert.ok(!suite('led.on(|)', 'Led.RED'));
});

test('never an exception, wherever the cursor is', () => {
  const programme = `${DEBUT}while True:\n    if boutons.is_pressed('A'):\n        ecran.text("x", at='N', color=RED\n    led.on(\n  ecran.face('ha\nx = [1, (\n`;
  for (let p = 0; p <= programme.length; p += 1) {
    const code = `${programme.slice(0, p)}|${programme.slice(p)}`;
    for (const texte of [code, code.slice(0, p + 1)]) {
      const etat = etatEssai(texte);
      const r = completer(API)(new CompletionContext(etat, p, true));
      for (const o of r?.options ?? []) etat.update(insertion(etat, o, r.from, p));
    }
  }
});

// ---- After == and !=.

const GESTES = 'LEFT RIGHT UP DOWN NEAR FAR NONE'.split(' ').map((n) => `Gesture.${n}`);
const DIRECTIONS = [...cites('N NE E SE S SW W NW'.split(' ')), "''"];
const CAPTEURS = `${DEBUT}from steami import Compass, Distance\nboussole = Compass()\ndistance = Distance()\n`;

test('after == or !=, the values of the other side, and « nothing » last', () => {
  for (const [code, attendues] of Object.entries({
    'if geste.read() == |': GESTES,
    'if geste.read() != |': GESTES,
    'if geste.read() == |:\n    led.on()': GESTES,
    'if geste.read() == |\n    led.on()': GESTES,
    'g = geste.read()\nif g == |': GESTES,
    'while True:\n    g = geste.read()\n    if g == |': GESTES,
    'g = Gesture.NONE\nwhile True:\n    if g == |\n    g = geste.read()': GESTES,
    'if led and geste.read() == |': GESTES,
    'if geste.read() == | and led:': GESTES,
    'if not geste.read() == |': GESTES,
    'if led or not (geste.read() == |)': GESTES,
    'print(geste.read() == |)': GESTES,
    'x = geste.read() == |\nled.on()': GESTES,
    'x = 1 if geste.read() == | else 2': GESTES,
    'if boutons.wait_for_press() == |': cites(BOUTONS),
    'if boussole.direction() == |': DIRECTIONS,
    "if boutons.wait_for_press() == '|'": BOUTONS,
    "if boussole.direction() == '|": DIRECTIONS.slice(0, -1).map((d) => d.slice(1, -1)),
    'if geste.read() == ge|': GESTES,
    // A comment is not what is compared.
    'if geste.read() == |  # vers la gauche': GESTES,
    'if geste.read() == |  # vers la gauche\n    led.on()': GESTES,
    'if geste.read() == |# vers la gauche\n    led.on()': GESTES,
    'if geste.read() == |:  # vers la gauche\n    led.on()': GESTES,
    'x = geste.read() == |  # vers la gauche\nled.on()': GESTES,
    'if (geste.read() == |  # vers la gauche\n    or led):\n    led.on()': GESTES,
    "if boutons.wait_for_press() == '|  # a\n    led.on()": BOUTONS,
    'led.on(|  # rouge\nled.off()': LEDS,
    "ecran.title('a', color= |  # rouge\nled.off()": COULEURS,
    // The last of a chain.
    "if 'A' == boutons.wait_for_press() == |": cites(BOUTONS),
    "x = 'A' == boutons.wait_for_press() != |\n": cites(BOUTONS),
    // A text that is one of the values does not change the type.
    "direction = ''\nwhile True:\n    direction = boussole.direction()\n    if direction == |":
      DIRECTIONS,
    "bouton = 'A'\nbouton = boutons.wait_for_press()\nif bouton == |": cites(BOUTONS),
  })) {
    assert.deepEqual(premiers(attendues.length, CAPTEURS + code), attendues, code);
  }
});

test('after ==: not by itself without its space, for True, nor for a number', () => {
  for (const code of [
    'if geste.read() ==|',
    "if boutons.is_pressed('A') == |",
    'if distance.read() == |',
    'if radio.devices() == |',
    'if inconnu == |',
    'if geste.read() > |',
    'if geste.read() == |g',
    'x = geste.read() == 3 |',
    'x = geste.read() ==\n|',
    "bouton = 'Bonjour'\nbouton = boutons.wait_for_press()\nif bouton == |",
    "if ('A' == boutons.wait_for_press()) == |",
  ]) {
    assert.equal(proposer(CAPTEURS + code), null, code);
  }
  assert.deepEqual(premiers(7, `${CAPTEURS}if geste.read() ==|`, true), GESTES);
  assert.deepEqual(premiers(2, `${CAPTEURS}if boutons.is_pressed('A') == |`, true), [
    'True',
    'False',
  ]);
  // A word of Python there is a mistake.
  const mots = labels(`${CAPTEURS}if geste.read() == |`, true);
  for (const mot of ['not', 'lambda', 'and', 'if']) assert.ok(!mots.includes(mot), mot);
  assert.ok(mots.includes('led') && mots.includes('str'));
  // A word at the left: the values too, but after two letters.
  assert.deepEqual(premiers(7, `${CAPTEURS}if ge| == geste.read():`), GESTES);
  assert.equal(proposer(`${CAPTEURS}if g| == geste.read():`), null);
  assert.ok(labels(`${CAPTEURS}if no| == geste.read():`).includes('not'));
});

test('after ==: the import and the quotes, as for a parameter', () => {
  const debut = 'import steami\ngeste = steami.Gesture()\n';
  assert.equal(labels(`${debut}if geste.read() == |`)[0], 'steami.Gesture.LEFT');
  const ecran = 'from steami import Screen\n';
  const ajoute = `${ecran}from steami_screen import RED\n\n`;
  const suite = 'def f():\n    fond = RED\n    if fond == ';
  assert.deepEqual(labels(`${ecran}${suite}|`), null);
  const connu = `${ajoute}${suite}`;
  assert.equal(labels(`${connu}|`)[0], 'RED');
  assert.equal(accepter(`${connu}|`, 'GREEN'), `${connu.replace('RED\n', 'RED, GREEN\n')}GREEN|`);
  assert.equal(
    accepter(`${CAPTEURS}if boutons.wait_for_press() == 'me|`, 'MENU'),
    `${CAPTEURS}if boutons.wait_for_press() == 'MENU'|`,
  );
  const phrase = (label) =>
    proposer(`${CAPTEURS}if boussole.direction() == |`).find((o) => o.label === label).phrase;
  assert.equal(phrase("'N'"), 'Nord.');
  assert.equal(phrase("''"), 'Pas de mesure.');
});

test("'' is not offered to a parameter", () => {
  const api = fausseApiTypee();
  api.types.LedColor.valeurs.unshift(["''", null]);
  assert.deepEqual(labels(`${DEBUT}led.on(|)`, true, api).slice(0, 3), LEDS);
  assert.ok(!labels(`${DEBUT}led.on(|)`, true, api).includes("''"));
});

// ---- A number.

test('where a number is expected: the variables with a number first, nothing hidden', () => {
  const code = `${CAPTEURS}a = 'x'\nn = 3\nz = distance.cm()\nfor i in range(3):\n    ecran.rect(|)`;
  assert.equal(proposer(code), null);
  const tout = labels(code, true);
  assert.deepEqual(tout.slice(0, 3).sort(), ['i', 'n', 'z']);
  const sans = labels(code.replace('ecran.rect', 'inconnu'), true);
  assert.deepEqual([...tout].sort(), [...sans].sort());
  // One that may be left out: its name comes before them.
  const apres = labels(`${CAPTEURS}from steami import tone\nn = 3\ntone(440, |)`, true);
  assert.deepEqual(apres.slice(0, 2), ['duration_ms=', 'n']);
});

// ---- After the dot.

test('after a value of Python: its methods, the useful ones first with a sentence', () => {
  assert.deepEqual(premiers(3, `${CAPTEURS}noms = radio.devices()\nnoms.|`), [
    'append',
    'pop',
    'insert',
  ]);
  for (const [code, premier] of Object.entries({
    "'a'.|": 'upper',
    "x = 'a'\nx.|": 'upper',
    'boussole.direction().|': 'upper',
    'radio.devices()[0].|': 'upper',
    '[1].|': 'append',
    'x = {}\nx.|': 'get',
    'ecran.center.|': 'count',
  })) {
    assert.equal(labels(CAPTEURS + code)[0], premier, code);
  }
  for (const code of ['x = 3\nx.|', 'x = True\nx.|', 'geste.read().|', 'x = range(3)\nx.|']) {
    assert.equal(proposer(CAPTEURS + code), null, code);
  }
  const option = proposer(`${DEBUT}[1].|`)[0];
  assert.match(option.phrase, /fin de la liste/);
  assert.equal(accepter('[1].|', 'append'), '[1].append(|)');
  assert.equal(accepter('[1].|', 'clear'), '[1].clear()|');
});

test('after the dot: what a function gives', () => {
  const imu = 'from steami import Accelerometer\nimu = Accelerometer()\n';
  assert.deepEqual(labels(`${imu}imu.read().|`), ['x', 'y', 'z']);
  assert.deepEqual(labels(`${imu}v = imu.read()\nv.|`), ['x', 'y', 'z']);
});

// ---- What was left of the expected values.

test('a name typed whole, that an unknown import * may give, is not imported', () => {
  const code = `from couleurs import *\n${DEBUT}ecran.title('a', color=RED|)`;
  assert.equal(accepter(code, 'RED'), code);
  const option = proposer(code, true).find((o) => o.label === 'RED');
  assert.ok(dejaEcrit(etatEssai(code), option));
  // Not written yet, it is.
  assert.match(accepter(code.replace('RED|', 'RE|'), 'RED'), /import RED\n/);
  assert.equal(accepter(code.replace('RED|', 'RE|D'), 'RED'), code);
});

test('a function called above the only import of a name: imported above', () => {
  const debut = 'from steami import Screen\necran = Screen()\n';
  const ajoute = 'from steami import Screen\nfrom steami_screen import RED\n\necran = Screen()\n';
  const f = (valeur, appel) =>
    `def f():\n    ecran.title('a', color=${valeur})\n${appel}from steami_screen import RED\n`;
  const g = 'def g():\n    f()\n';
  for (const appel of ['f()\n', 'while x:\n    f()\n', `${g}g()\n`]) {
    assert.equal(accepter(debut + f('|', appel), 'RED'), ajoute + f('RED|', appel), appel);
  }
  for (const appel of ['', g, 'x = 1\n']) {
    assert.equal(accepter(debut + f('|', appel), 'RED'), debut + f('RED|', appel), appel);
  }
  assert.equal(accepter(`${debut}${f('|', '')}f()\n`, 'RED'), `${debut}${f('RED|', '')}f()\n`);
});

test('an object of a class of the program is a variable that may hold the value', () => {
  const code = `class A:\n    pass\nmonobjet = A()\n${DEBUT}ecran.title('a', color=|)`;
  assert.ok(labels(code).includes('monobjet'));
  // Nor one that may be of two classes, also when it is said global.
  const deux = `class A:\n    pass\n${DEBUT}monobjet = A() if k else led\n`;
  for (const fin of ['', 'def f():\n    global monobjet\n    ']) {
    assert.ok(labels(`${deux}${fin}ecran.title('a', color=|)`).includes('monobjet'), fin);
  }
});
