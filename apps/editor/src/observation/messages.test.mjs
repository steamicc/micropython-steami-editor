import assert from 'node:assert/strict';
import test from 'node:test';
import { creerFiltre } from './messages.mjs';

const MESSAGE = '\x1e{"type": "i2c", "n": 1}\n';
const LU = { type: 'i2c', n: 1 };

// The pieces given one after the other: what each call shows, the end, and the messages.
function filtrer(...morceaux) {
  const messages = [];
  const filtre = creerFiltre((m) => messages.push(m));
  const montres = morceaux.map((m) => filtre.ajouter(m));
  const reste = filtre.finir();
  return { montres, reste, texte: montres.join('') + reste, messages };
}

test('ordinary output comes out at once', () => {
  const { montres, messages } = filtrer('a', ' {"type": 1}\n', 'b');
  assert.deepEqual(montres, ['a', ' {"type": 1}\n', 'b']);
  assert.deepEqual(messages, []);
});

test('a message is taken out of the output', () => {
  const seul = filtrer(MESSAGE);
  assert.equal(seul.texte, '');
  assert.deepEqual(seul.messages, [LU]);
  const colle = filtrer(`a${MESSAGE}b`);
  assert.equal(colle.texte, 'ab');
  assert.deepEqual(colle.messages, [LU]);
  const deux = filtrer(`${MESSAGE}\x1e{"type": "fin"}\r\nc`);
  assert.equal(deux.texte, 'c');
  assert.deepEqual(deux.messages, [LU, { type: 'fin' }]);
});

test('a message cut anywhere between two pieces', () => {
  const tout = `a${MESSAGE.replace('\n', '\r\n')}b`;
  for (let i = 0; i <= tout.length; i++) {
    const { montres, texte, messages } = filtrer(tout.slice(0, i), tout.slice(i));
    assert.equal(texte, 'ab', `cut at ${i}`);
    assert.deepEqual(messages, [LU], `cut at ${i}`);
    if (i > 0) assert.ok(montres[0].startsWith('a'), `'a' is held back, cut at ${i}`);
  }
  const lettres = filtrer(...tout);
  assert.equal(lettres.texte, 'ab');
  assert.deepEqual(lettres.messages, [LU]);
});

test('what is not a message comes out unchanged', () => {
  for (const texte of [
    '\x1eabc\n',
    '\x1e\n',
    '\x1e[1]\n',
    '\x1e{"n": 1}\n',
    '\x1e{a}\r\nb',
    '\x1e\x1e',
  ]) {
    const { texte: sorti, messages } = filtrer(texte);
    assert.equal(sorti, texte, JSON.stringify(texte));
    assert.deepEqual(messages, []);
  }
  assert.deepEqual(filtrer('\x1eabc').montres, ['\x1eabc']);
});

test('a message right after a lone separator is still read', () => {
  const { texte, messages } = filtrer(`\x1e${MESSAGE}`);
  assert.equal(texte, '\x1e');
  assert.deepEqual(messages, [LU]);
});

test('a very long line without an end is not held back', () => {
  const long = `\x1e{"type": "${'x'.repeat(4096)}`;
  assert.deepEqual(filtrer(long).montres, [long]);
  const fini = `${long}"}\n`;
  for (const morceaux of [[fini], [long, '"}\n']]) {
    const { texte, messages } = filtrer(...morceaux);
    assert.equal(texte, fini);
    assert.deepEqual(messages, []);
  }
});

// What the whole text shows and reads, cut at every position in turn.
function partoutCoupe(tout, montre, lus = []) {
  for (let i = 0; i <= tout.length; i++) {
    const { texte, messages } = filtrer(tout.slice(0, i), tout.slice(i));
    assert.equal(texte, montre, `${JSON.stringify(tout)} cut at ${i}`);
    assert.deepEqual(messages, lus, `${JSON.stringify(tout)} cut at ${i}`);
  }
  const lettres = filtrer(...tout);
  assert.equal(lettres.texte, montre);
  assert.deepEqual(lettres.messages, lus);
}

const TRACE = 'Traceback (most recent call last):\r\n  File "main.py"\r\n';
// A message cut by Stop, more or less far.
const MORCEAUX = ['\x1e{', '\x1e{"t', '\x1e{"type"', '\x1e{"type": "i2c", "d": [1,'];

test('a cut message followed by a traceback on its line is not shown', () => {
  for (const morceau of MORCEAUX) partoutCoupe(`a${morceau}${TRACE}`, `a${TRACE}`);
});

test('a cut message and its end of line are not shown', () => {
  for (const morceau of MORCEAUX) {
    partoutCoupe(`a\n${morceau}\r\n${TRACE}`, `a\n${TRACE}`);
    partoutCoupe(`${morceau}\r\nMPY: soft reboot\r\n`, 'MPY: soft reboot\r\n');
    partoutCoupe(`${morceau}\nfini\n`, 'fini\n');
  }
});

test('a cut message followed by another one is not shown', () => {
  for (const morceau of MORCEAUX) partoutCoupe(`a${morceau}${MESSAGE}b`, 'ab', [LU]);
});

test('a line that starts like a message and is not one is not shown', () => {
  partoutCoupe('\x1e{"type": 1}\nb', 'b');
});

test('a very long piece of a message is given back', () => {
  const long = `\x1e{"type": "${'x'.repeat(4096)}`;
  for (const fin of ['\n', TRACE, MESSAGE]) {
    const { texte } = filtrer(long, fin);
    assert.equal(texte, fin === MESSAGE ? long : `${long}${fin}`);
  }
});

test('the end drops a piece of a message and gives any other rest', () => {
  assert.equal(filtrer('a\x1e{"type": "i2c", "d').texte, 'a');
  for (const reste of ['\x1e{', '\x1e{"ty', '\x1e{"type"', '\x1e{"type"\r', '\x1e{\r']) {
    assert.equal(filtrer(reste).reste, '', JSON.stringify(reste));
  }
  for (const reste of ['\x1e', '\x1e{"n": 1', '\x1e{a', '\x1e{"typo']) {
    assert.equal(filtrer(reste).reste, reste);
  }
  const filtre = creerFiltre(() => {});
  filtre.ajouter('\x1e{a');
  assert.equal(filtre.finir(), '\x1e{a');
  assert.equal(filtre.finir(), '');
  assert.equal(filtre.ajouter('b'), 'b');
});

// The DAPLink loses characters when the page is busy, and puts this in their place.
const PERDU = '<DAPLink:Overflow>\n';
// Same numbers at each run.
function hasard(graine) {
  let x = graine * 7919 + 1;
  return () => {
    x = (x * 48271) % 2147483647;
    return x / 2147483647;
  };
}

// Whole, in two pieces cut at every point, in pieces of 62 bytes and letter by letter.
function partout(tout, attendu, messages = [], pertes = 1) {
  const decoupes = [[tout], tout.match(/[\s\S]{1,62}/g), [...tout]];
  for (let i = 1; i < tout.length; i++) decoupes.push([tout.slice(0, i), tout.slice(i)]);
  for (const morceaux of decoupes) {
    const recus = [];
    let perdus = 0;
    const filtre = creerFiltre(
      (m) => recus.push(m),
      () => perdus++,
    );
    const texte = morceaux.map((m) => filtre.ajouter(m)).join('') + filtre.finir();
    const ou = JSON.stringify(morceaux.slice(0, 3));
    assert.equal(texte, attendu, ou);
    assert.deepEqual(recus, messages, ou);
    assert.equal(perdus > 0, pertes > 0, ou);
  }
}

test('a message cut by the DAPLink: the rest of it is dropped too', () => {
  const coupe = `\x1e{"type":"suites","d":"LAA4ADwAMA${PERDU}AAkADAANAA4${PERDU}}\r\n`;
  partout(`a\r\n${coupe}['0x1e']\r\n`, "a\r\n['0x1e']\r\n");
  partout(`\x1e{"type":"suites","d":"LAA4${PERDU}ADwA"}\r\nb`, 'b');
});

// A hard Timer runs during the sending. Its text is lost with the start of the message.
test('a message in which a callback printed: its rest is dropped', () => {
  for (const [debut, reste] of [
    ['\x1e{"type":"valeur","ligne":3,"passage":9,"v":["2', '1.5"]}'],
    ['\x1e{"type":"suites","d":"LAA4', 'ADwA"}'],
    ['\x1e{"type":"capture_fin","k":1}', ''],
  ]) {
    partout(`a\r\n${debut}tic\r\n${reste}\r\n22\r\n${MESSAGE}b`, 'a\r\n22\r\nb', [LU], 0);
  }
  // What cannot be a rest is of the program.
  partout('\x1e{"type":"valeur","v":["2tic\r\n22\r\n', '22\r\n', [], 0);
});

test('a message in which a callback printed without an end of line: nothing else is dropped', () => {
  const abime = '\x1e{"type":"valeur","ligne":3,"passage":.9,"v":["2"]}\r\n';
  // At once: the program waits for the keyboard.
  assert.equal(creerFiltre(() => {}).ajouter(`${abime}Nom ? `), 'Nom ? ');
  partout(`${abime}\r\nMenu\r\n`, '\r\nMenu\r\n', [], 0);
  partout(`${abime} "b": 2}\r\n`, ' "b": 2}\r\n', [], 0);
});

test('cut right at its start', () => {
  for (const debut of ['\x1e', '\x1e{', '\x1e{"ty', '\x1e{"type"']) {
    partout(`a${debut}${PERDU}AAkA"}\r\nb`, 'ab');
  }
});

test('a new message or a traceback ends what is dropped', () => {
  const coupe = `\x1e{"type":"suites","d":"LAA4${PERDU}`;
  partout(`${coupe}AAkA"}${MESSAGE}b`, 'b', [LU]);
  partout(`${coupe}AAkA${MESSAGE}b`, 'AAkAb', [LU]);
  partout(`${coupe}${MESSAGE}b`, 'b', [LU]);
  const trace = 'Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n';
  partout(`${coupe}AAkA"}${trace}`, trace);
  partout(`${coupe}21.5${trace}`, `21.5${trace}`);
});

test('the marker outside a message stays in the text of the pupil', () => {
  const texte = `a${PERDU}b\r\n\x1eabc${PERDU}c\r\n`;
  partout(texte, texte, [], 0);
});

// A message that lost its end with its end of line: the next line is of the program.
const SANS_FIN = `\x1e{"type":"capture_fin","k":1${PERDU}`;

test('after a lost message, a line of the program is not eaten', () => {
  partout(`${SANS_FIN}21.5\r\n22\r\n`, '21.5\r\n22\r\n');
  partout(`${SANS_FIN}{'t': 21.5}\r\nb`, "{'t': 21.5}\r\nb");
  partout(`${SANS_FIN}{'t': 1}${PERDU}b`, `{'t': 1}${PERDU}b`);
  // A print without its end of line, shown when the program ends.
  partout(`${SANS_FIN}21.5`, '21.5');
  partout(`${SANS_FIN}21.5${MESSAGE}`, '21.5', [LU]);
});

test('what can be the end of a message is dropped', () => {
  for (const fin of ['', '\r', '}', '}\r', 'AAkA"}\r']) partout(`${SANS_FIN}${fin}\nb`, 'b');
  partout(`${SANS_FIN}AAkA"}`, '');
});

test('a very long line after a lost message is shown whole, at once', () => {
  const long = `${'x'.repeat(4096)}}\r\n`;
  partout(`${SANS_FIN}${long}`, long);
  const filtre = creerFiltre(() => {});
  assert.equal(filtre.ajouter(SANS_FIN + long.slice(0, 4097)), long.slice(0, 4097));
  assert.equal(filtre.ajouter('{'), '{');
  assert.equal(creerFiltre(() => {}).ajouter(`${SANS_FIN}{'a`), "{'a");
});

test('a text without any message never loses a character', () => {
  // Pieces of what a program may print, markers included, drawn and cut at random.
  const BOUTS = ['a', '21.5', ' ', '\r', '\n', '}', '{', '"', PERDU, '<DAPL', TRACE, '\x1e', 'x'];
  for (let graine = 1; graine <= 500; graine++) {
    const alea = hasard(graine);
    const tirer = (n) => Math.floor(alea() * n);
    let texte = '';
    for (let i = tirer(30); i >= 0; i--) texte += BOUTS[tirer(BOUTS.length)];
    // Without the start of a message.
    texte = texte.replaceAll('\x1e', '\x1e.');
    const filtre = creerFiltre(() => assert.fail('no message here'));
    let montre = '';
    for (let i = 0, n; i < texte.length; i += n) {
      n = 1 + tirer(8);
      montre += filtre.ajouter(texte.slice(i, i + n));
    }
    assert.equal(montre + filtre.finir(), texte, `seed ${graine}: ${JSON.stringify(texte)}`);
  }
});

test('a value that holds the first line of a traceback: the message is read whole', () => {
  const trace = 'Traceback (most recent call last):';
  for (const texte of [`'${trace}'`, `'${trace}\\n  Fil…`, trace]) {
    const lu = { type: 'valeur', v: [texte] };
    const tout = `a\x1e${JSON.stringify(lu)}\r\nb`;
    for (let i = 0; i <= tout.length; i++) {
      const recu = filtrer(tout.slice(0, i), tout.slice(i));
      assert.equal(recu.texte, 'ab', `${texte}, cut at ${i}`);
      assert.deepEqual(recu.messages, [lu], `${texte}, cut at ${i}`);
    }
  }
});
