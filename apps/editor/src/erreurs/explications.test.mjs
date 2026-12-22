import assert from 'node:assert/strict';
import { test } from 'node:test';
import { erreurExpliquee, expliquer, preciser } from './explications.mjs';

// The messages are those of MicroPython (MP_ERROR_TEXT in py/), as the stm32 port
// gives them: MICROPY_ERROR_REPORTING_NORMAL (py/mpconfig.h).
for (const [type, message, titre, conseil] of [
  ['SyntaxError', 'invalid syntax', /écriture du code/, /deux-points.*parenthèses/],
  ['IndentationError', 'unexpected indent', /Décalage/, /espaces au début/],
  ['NameError', "name 'ecran2' isn't defined", /Nom inconnu : ecran2/, /« ecran2 »/],
  ['NameError', 'local variable referenced before assignment', /avant d’avoir/, /global/],
  ['TypeError', "unsupported types for __add__: 'str', 'int'", /Opération/, /str\(\)/],
  [
    'TypeError',
    'function takes 2 positional arguments but 3 were given',
    /Appel de fonction/,
    /nombre/,
  ],
  ['TypeError', 'function expected at most 3 arguments, got 4', /Appel de fonction/, /nombre/],
  ['TypeError', "function got multiple values for argument 'x'", /Appel de fonction/, /nombre/],
  ['TypeError', "'freq' argument required", /Appel de fonction/, /nombre/],
  ['TypeError', 'argument num/types mismatch', /Appel de fonction/, /type/],
  ['TypeError', 'argument has wrong type', /Appel de fonction/, /type/],
  ['TypeError', "can't convert 'int' object to str implicitly", /Opération/, /str\(\)/],
  ['TypeError', 'format string needs more arguments', /Opération/, /str\(\)/],
  ['TypeError', "format string didn't convert all arguments", /Opération/, /str\(\)/],
  ['AttributeError', "'Screen' object has no attribute 'titre'", /: titre$/, /après le point/],
  ['ImportError', "no module named 'numpy'", /Module absent de la carte : numpy/, /ordinateur/],
  ['ImportError', "can't import name Scren", /: Scren$/, /fichier du projet/],
  ['ValueError', 'invalid syntax for integer with base 10', /Valeur refusée/, /int\(\)/],
  ['ZeroDivisionError', 'divide by zero', /Division par zéro/, /ne vaut pas zéro/],
  [
    'MemoryError',
    'memory allocation failed, allocating 512 bytes',
    /Mémoire de la carte pleine/,
    /listes/,
  ],
]) {
  test(`${type}: ${message}`, () => {
    const r = expliquer({ type, message });
    assert.match(r.titre, titre);
    assert.match(r.conseil, conseil);
  });
}

// The values of py/mperrno.h; the name only comes for the ones of moderrno.c.
for (const [message, titre] of [
  // Also what open() and os.listdir() give for a folder that is no disk.
  ['[Errno 19] ENODEV', /^Composant absent ou chemin introuvable \(code 19, ENODEV\)$/],
  ['19', /^Composant absent ou chemin introuvable \(code 19\)$/],
  ['[Errno 5] EIO', /composant ne répond pas \(code 5, EIO\)/],
  ['[Errno 110] ETIMEDOUT', /composant ne répond pas \(code 110, ETIMEDOUT\)/],
  ['110', /composant ne répond pas \(code 110\)/],
  ['[Errno 2] ENOENT', /Fichier introuvable \(code 2, ENOENT\)/],
  ['[Errno 2] ENOENT: mesures.csv', /Fichier introuvable \(code 2, ENOENT\)/],
  ['[Errno 22] EINVAL', /opération.*\(code 22, EINVAL\)/],
  ['28', /opération.*\(code 28\)/],
  ["(16, 'bus')", /opération.*\(code 16\)/],
]) {
  test(`OSError: ${message}`, () => {
    const r = expliquer({ type: 'OSError', message });
    assert.match(r.titre, titre);
    assert.ok(r.conseil);
  });
}

test('OSError with a text: the text, and no cause made up', () => {
  const r = expliquer({ type: 'OSError', message: 'BLE not active' });
  assert.doesNotMatch(r.titre, /composant|code/);
  assert.match(r.conseil, /BLE not active/);
});

test('an error of a driver made from OSError keeps the code', () => {
  const r = expliquer({ type: 'BME280Error', message: '[Errno 19] ENODEV' });
  assert.match(r.titre, /Composant absent ou chemin introuvable \(code 19, ENODEV\)/);
  const eio = expliquer({ type: 'BME280Error', message: '[Errno 5] EIO' });
  assert.match(eio.titre, /composant ne répond pas \(code 5, EIO\)/);
});

test('any other type: its name and its message', () => {
  const r = expliquer({ type: 'BME280NotFound', message: 'no BME280 at 0x76' });
  assert.match(r.titre, /BME280NotFound/);
  assert.match(r.conseil, /no BME280 at 0x76/);
  assert.ok(expliquer({ type: 'AssertionError', message: '' }).conseil);
});

test('the end of a program is not an error: no advice', () => {
  for (const type of ['KeyboardInterrupt', 'SystemExit']) {
    const r = expliquer({ type });
    assert.ok(r.titre);
    assert.equal('conseil' in r, false);
  }
});

// "steami.version" is only said missing once steami was found: here, perhaps the file
// of the project.
test('a file of the project that may take the place of a module of the board', () => {
  const type = 'ImportError';
  const message = "no module named 'steami.version'";
  const { conseil } = expliquer({ type, message, fichiers: ['main.py', 'steami.py'] });
  assert.match(conseil, /steami\.py/);
  assert.doesNotMatch(conseil, /c’est lui/);
  assert.doesNotMatch(expliquer({ type, message, fichiers: ['main.py'] }).conseil, /steami\.py/);
});

test('a name missing in a module: its name is not in the message', () => {
  const type = 'AttributeError';
  const { conseil } = expliquer({ type, message: "'module' object has no attribute 'Screen'" });
  assert.match(conseil, /orthographe.*fichier du projet.*module de la carte/);
  const objet = expliquer({ type, message: "'Screen' object has no attribute 'titre'" });
  assert.doesNotMatch(objet.conseil, /fichier du projet/);
});

test('the __getattr__ of a package of the board gives the bare name', () => {
  // steami/__init__.py raises AttributeError(name): "AttributeError: valeur".
  const r = expliquer({ type: 'AttributeError', message: 'valeur' });
  assert.equal(r.titre, 'Nom inconnu après un point : valeur');
  assert.match(r.conseil, /orthographe/);
  const autre = expliquer({ type: 'AttributeError', message: 'not a name here' });
  assert.match(autre.titre, /AttributeError/);
});

// Run by Essayer, which does not write main.py on the board.
test('from main import x: main.py is not a module, and is not to be renamed', () => {
  const { titre, conseil } = erreurExpliquee({
    traceback:
      'Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\n' +
      '  File "/ram/capteurs.py", line 1, in <module>\r\n' +
      "ImportError: no module named 'main'\r\n",
    lancement: essai,
  });
  assert.match(titre, /: main$/);
  assert.match(conseil, /« Essayer » .* sans l’y copier.*autre fichier/);
  assert.doesNotMatch(conseil, /importé\.|renommer/i);
});

// Envoyer, main.py deleted from the board, then "import main" typed in the
// console: Essayer has nothing to do with it.
test('import main typed in the console: the advice of any missing module', () => {
  for (const lancement of [essai, envoi]) {
    const { titre, conseil } = erreurExpliquee({
      traceConsole: TRACE('"<stdin>", line 1, in <module>', "ImportError: no module named 'main'"),
      lancement,
    });
    assert.match(titre, /: main$/);
    assert.doesNotMatch(conseil, /Essayer/);
    assert.match(conseil, /orthographe du module/);
  }
});

// Essayer, then Ctrl-D: /ram is gone.
test('a module of the project that is no longer on the board: how to put it back', () => {
  const { conseil } = erreurExpliquee({
    traceConsole: TRACE(
      '"<stdin>", line 1, in <module>',
      "ImportError: no module named 'capteurs'",
    ),
    lancement: essai,
  });
  assert.match(
    conseil,
    /ne trouve pas le fichier capteurs\.py.*« Essayer ».*« Envoyer sur la carte »/,
  );
  assert.doesNotMatch(conseil, /importé|renommer/i);
});

test('the path of a file, for ENODEV only (extmod/vfs.c)', () => {
  const conseil = (message) => expliquer({ type: 'OSError', message }).conseil;
  assert.match(conseil('[Errno 19] ENODEV'), /branchement.*fichier.*chemin\.$/);
  assert.doesNotMatch(conseil('[Errno 5] EIO'), /chemin/);
});

test('a very long name or message is cut: it is whole in the output', () => {
  const long = 'x'.repeat(3000);
  assert.ok(
    expliquer({ type: 'NameError', message: `name '${long}' isn't defined` }).titre.length < 100,
  );
  assert.ok(expliquer({ type: long, message: long }).titre.length < 100);
  assert.ok(expliquer({ type: 'MaPanne', message: long }).conseil.length < 300);
});

const TRACE = (cadre, erreur = 'NameError: x') =>
  `Traceback (most recent call last):\r\n  File ${cadre}\r\n${erreur}\r\n`;
const essai = { projet: 'p1', fichiers: ['main.py', 'capteurs.py'], enMemoire: true };
const envoi = { ...essai, enMemoire: false };

test('what the console shows: the advice, and the line when it is in the project', () => {
  const dans = (lancement, cadre) => erreurExpliquee({ traceback: TRACE(cadre), lancement }).lien;
  assert.deepEqual(dans(essai, '"<stdin>", line 7, in <module>'), {
    projet: 'p1',
    fichier: 'main.py',
    ligne: 7,
  });
  assert.equal(dans(essai, '"/ram/capteurs.py", line 2').fichier, 'capteurs.py');
  assert.equal(dans(envoi, '"capteurs.py", line 2').fichier, 'capteurs.py');
  assert.equal(dans(envoi, '"main.py", line 2').fichier, 'main.py');
  // Run in memory, then Ctrl-D: this main.py is the one of the board.
  assert.equal(dans(essai, '"main.py", line 2'), null);
  // Nothing was run from here.
  assert.equal(dans(undefined, '"main.py", line 2'), null);
});

test('a line typed in the console: explained, never a line of main.py', () => {
  const r = erreurExpliquee({ traceConsole: TRACE('"<stdin>", line 1'), lancement: essai });
  assert.match(r.titre, /Nom inconnu/);
  assert.equal(r.lien, null);
});

test('nothing to explain: no error, a stop, the end of the program', () => {
  assert.equal(erreurExpliquee({ traceback: null }), null);
  for (const fin of ['KeyboardInterrupt: ', 'SystemExit: ']) {
    const traceback = TRACE('"<stdin>", line 1', fin);
    assert.equal(erreurExpliquee({ traceback, lancement: essai }), null);
  }
});

// A module of the board, or the console: there is no line to go to.
test('no line spoken of as if it were shown', () => {
  for (const erreur of [
    'SyntaxError: invalid syntax',
    'OSError: 28',
    'OSError: BLE not active',
    'MaPanne: x',
    'AssertionError: ',
  ]) {
    for (const etat of [
      { traceback: TRACE('"bme280/device.py", line 12, in _read', erreur) },
      { traceConsole: TRACE('"<stdin>", line 1', erreur) },
    ]) {
      const { conseil, lien } = erreurExpliquee({ ...etat, lancement: essai });
      assert.equal(lien, null);
      assert.doesNotMatch(conseil, /ligne indiquée/, erreur);
    }
  }
});

test('a function that is not simulated asks for the board, not for a correction', () => {
  const lancement = { projet: 'p1', fichiers: ['main.py', 'robot.py'], enMemoire: false };
  const trace = (fichier, nom) =>
    `Traceback (most recent call last):\n  File "${fichier}", line 3, in <module>\nOSError: La fonction ${nom} n’est pas encore simulée\n`;
  const lire = (traceback, simulee = true) =>
    erreurExpliquee({ traceback, traceConsole: null, lancement, simulee });

  const dht = lire(trace('main.py', 'dht'));
  assert.equal(dht.titre, 'Ligne 3 : le module dht n’existe pas dans le simulateur');
  assert.match(dht.conseil, /^Le programme est juste/);
  assert.equal(dht.nonSimule, 'dht');
  assert.deepEqual(dht.lien, { projet: 'p1', fichier: 'main.py', ligne: 3 });
  assert.match(lire(trace('robot.py', 'dht')).titre, /^Ligne 3 de robot\.py : /);
  assert.equal(
    lire(trace('main.py', 'PWM')).titre,
    'Ligne 3 : « PWM » n’existe pas dans le simulateur',
  );
  // The functions of pairing share their name.
  const appairage = lire(trace('main.py', 'gap_pair'));
  assert.equal(appairage.titre, 'Ligne 3 : l’appairage Bluetooth n’existe pas dans le simulateur');
  assert.equal(appairage.nonSimule, 'gap_pair');
  // On the board, it is only a message of the program.
  assert.equal(lire(trace('main.py', 'dht'), false).nonSimule, undefined);
  // Another error in the simulator keeps its explanation.
  const zero =
    'Traceback (most recent call last):\n  File "main.py", line 2, in <module>\nZeroDivisionError: divide by zero\n';
  assert.deepEqual(lire(zero), lire(zero, false));
});

// The cause found by the checker replaces the general advice, for the same line.
const FAUTE = { cause: 'ouvert', detail: '(', de: 0, a: 1, ligne: 2, ligneMoteur: 3 };
const EXPLICATION = {
  titre: 'T',
  conseil: 'C',
  type: 'SyntaxError',
  lien: { projet: 'p1', fichier: 'main.py', ligne: 3 },
};

test('preciser: the cause and its line replace the advice and the line', () => {
  assert.deepEqual(preciser(EXPLICATION, FAUTE), {
    ...EXPLICATION,
    conseil: 'Cette parenthèse n’est jamais fermée.',
    lien: { projet: 'p1', fichier: 'main.py', ligne: 2 },
  });
  const decalage = { ...EXPLICATION, type: 'IndentationError' };
  assert.equal(preciser(decalage, FAUTE).conseil, 'Cette parenthèse n’est jamais fermée.');
});

test('preciser: not for another line of MicroPython, another type, no link, no mistake', () => {
  const pas = (explication, faute) => assert.equal(preciser(explication, faute), explication);
  pas(EXPLICATION, { ...FAUTE, ligneMoteur: 4 });
  pas({ ...EXPLICATION, type: 'NameError' }, FAUTE);
  pas({ ...EXPLICATION, lien: null }, FAUTE);
  pas(EXPLICATION, null);
  // No cause sure: the list of things to check says more.
  pas(EXPLICATION, { ...FAUTE, cause: 'autre', detail: null });
});

test('erreurExpliquee gives the type', () => {
  const r = erreurExpliquee({
    traceback: TRACE('"<stdin>", line 3, in <module>', 'SyntaxError: invalid syntax'),
    lancement: essai,
  });
  assert.equal(r.type, 'SyntaxError');
});

test('preciser: what to do with an unknown name, when the program still has it there', () => {
  const generale = erreurExpliquee({
    traceback: TRACE('"<stdin>", line 3, in <module>', "NameError: name 'sleep' isn't defined"),
    lancement: essai,
  });
  assert.equal(generale.nom, 'sleep');
  const nom = { cause: 'nomInconnu', detail: 'sleep', ligne: 3, ligneMoteur: null };
  const importe = { ...nom, aide: 'import', proposition: 'from time import sleep' };
  assert.deepEqual(preciser(generale, importe), {
    ...generale,
    conseil: 'Il manque peut-être un import : from time import sleep',
  });
  const absent = { ...nom, aide: 'absent', proposition: 'OSError' };
  assert.equal(
    preciser(generale, absent).conseil,
    'Ce nom n’existe pas dans MicroPython. Utiliser OSError à la place.',
  );
  const proche = { ...nom, aide: 'proche', proposition: 'sleep_ms' };
  assert.equal(preciser(generale, proche).conseil, 'Peut-être sleep_ms ?');
  // Nobody knows, another name, another line, another error: the general advice.
  const pas = (faute, explication = generale) =>
    assert.equal(preciser(explication, faute), explication);
  pas({ ...nom, aide: null, proposition: null });
  pas({ ...importe, detail: 'sleep_ms' });
  pas({ ...importe, ligne: 4 });
  pas(null);
  pas(importe, { ...generale, type: 'SyntaxError' });
});

test('a local variable without a value is not an unknown name', () => {
  const r = erreurExpliquee({
    traceback: TRACE(
      '"<stdin>", line 3, in f',
      'NameError: local variable referenced before assignment',
    ),
    lancement: essai,
  });
  assert.equal(r.nom, undefined);
});

test('preciser: a name unknown after a dot, or in an import', () => {
  const pour = (message) =>
    erreurExpliquee({
      traceback: TRACE('"<stdin>", line 3, in <module>', message),
      lancement: essai,
    });
  const attribut = pour("AttributeError: 'Led' object has no attribute 'onn'");
  assert.equal(attribut.nom, 'onn');
  assert.equal(pour('AttributeError: Ledd').nom, 'Ledd');
  const faute = { cause: 'nomInconnu', detail: 'onn', aide: 'membre', objet: 'led', ligne: 3 };
  const conseil = (proposition) => preciser(attribut, { ...faute, proposition }).conseil;
  assert.equal(conseil('on'), 'Peut-être on ?');
  // The advice of the error says more than how to see the names.
  assert.equal(conseil(null), attribut.conseil);
  assert.equal(preciser(attribut, { ...faute, proposition: 'on', ligne: 4 }), attribut);
  // A name alone is not the one of an AttributeError, nor the other way round.
  assert.equal(preciser(attribut, { ...faute, aide: 'proche', proposition: 'on' }), attribut);

  const importe = pour("ImportError: can't import name Ledd");
  assert.equal(importe.nom, 'Ledd');
  const dImport = { ...faute, detail: 'Ledd', aide: 'importe', objet: 'steami' };
  assert.equal(preciser(importe, { ...dImport, proposition: 'Led' }).conseil, 'Peut-être Led ?');
  const parSteami = pour('AttributeError: Ledd');
  assert.equal(preciser(parSteami, { ...dImport, proposition: 'Led' }).conseil, 'Peut-être Led ?');
  assert.equal(pour("ImportError: no module named 'numpy'").nom, undefined);
});
