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
  const led = { module: 'steami', classe: 'Led', nom: 'on' };
  assert.equal(typeDuParametre(led, 'color'), 'couleurLed');
  assert.equal(typeDuParametre(led, 'constructor'), null);
  assert.equal(typeDuParametre({ ...led, nom: 'toString' }, 'color'), null);
  assert.equal(typeDuParametre({ module: 'steami', classe: 'Pad' }, 'pad'), 'pastille');
  for (const module of ['steami', 'steami_screen']) {
    const ecran = { module, classe: 'Screen', nom: 'arc' };
    assert.equal(typeDuParametre(ecran, 'color'), 'couleur');
    assert.equal(typeDuParametre({ ...ecran, nom: undefined }, 'color'), null);
  }
  assert.equal(typeDuParametre({ module: 'random', classe: null, nom: 'randint' }, 'a'), null);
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
    'geste.name(|)': ['Gesture.LEFT', 'Gesture.RIGHT', 'Gesture.UP', 'Gesture.DOWN'],
    'Pad(|)': ['PAD_P24', 'PAD_P25', 'PAD_P28', 'PAD_P29'],
    "ecran.text('a', at='|": POSITIONS,
    "ecran.face('|)": VISAGES,
    'boutons.is_pressed("|")': BOUTONS,
    'while True:\n    led.on(|': LEDS,
  })) {
    assert.deepEqual(premiers(attendues.length, DEBUT + code), attendues, code);
  }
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
