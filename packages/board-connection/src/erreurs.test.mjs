import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES_ERREURS, creerExplications } from './erreurs.mjs';

const { expliquer, erreurExpliquee } = creerExplications();

const TRACE = (cadre, erreur = 'NameError: x') =>
  `Traceback (most recent call last):\r\n  File ${cadre}\r\n${erreur}\r\n`;
const essai = { projet: 'p1', fichiers: ['main.py', 'capteurs.py'], enMemoire: true };
const envoi = { ...essai, enMemoire: false };

// Les messages de MicroPython (MP_ERROR_TEXT dans py/), tels que le port stm32 les donne :
// MICROPY_ERROR_REPORTING_NORMAL (py/mpconfig.h).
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
  ['ImportError', "can't import name Scren", /: Scren$/, /orthographe/],
  ['ValueError', 'invalid syntax for integer with base 10', /Valeur refusée/, /int\(\)/],
  ['ZeroDivisionError', 'divide by zero', /Division par zéro/, /ne vaut pas zéro/],
  ['IndexError', 'list index out of range', /^Indice en dehors de la liste$/, /de 0 à 2/],
  ['IndexError', 'str index out of range', /^Indice en dehors du texte$/, /de 0 à 2/],
  ['IndexError', 'string index out of range', /^Indice en dehors du texte$/, /len\(\)/],
  // Aussi '{} {}'.format(1) (py/objstr.c).
  ['IndexError', 'tuple index out of range', /^Indice en dehors du tuple$/, /format\(\)/],
  ['IndexError', 'index out of range', /^Indice trop grand ou trop petit$/, /de 0 à 2/],
  ['IndexError', 'bytearray index out of range', /^Indice trop grand/, /de 0 à 2/],
  ['IndexError', 'pop from empty list', /^Rien à retirer/, /len\(\)/],
  ['IndexError', 'empty', /^Rien à retirer/, /len\(\)/],
  ['KeyError', 'temperature', /^Clé absente : temperature$/, /orthographe.*\bin\b/],
  ['KeyError', '3', /^Clé absente : 3$/, /texte et un nombre/],
  ['KeyError', 'popitem(): dictionary is empty', /^Rien à retirer/, /len\(\)/],
  ['KeyError', 'pop from an empty set', /^Rien à retirer/, /len\(\)/],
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

// Les valeurs de py/mperrno.h ; le nom ne vient que pour celles de moderrno.c.
for (const [message, titre] of [
  // Aussi ce que donnent open() et os.listdir() pour un dossier qui n'est pas un disque.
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

test('une clé trop longue est coupée dans le titre, et une clé vide a un titre', () => {
  assert.equal(
    expliquer({ type: 'KeyError', message: 'a'.repeat(60) }).titre,
    `Clé absente : ${'a'.repeat(39)}…`,
  );
  assert.equal(expliquer({ type: 'KeyError', message: '' }).titre, 'Clé absente');
});

test('une IndexError du programme, avec son texte à lui : le texte', () => {
  const r = expliquer({ type: 'IndexError', message: 'mesure 12 absente' });
  assert.match(r.titre, /IndexError/);
  assert.match(r.conseil, /mesure 12 absente/);
});

test('une OSError avec un texte : le texte, sans cause inventée', () => {
  const r = expliquer({ type: 'OSError', message: 'BLE not active' });
  assert.doesNotMatch(r.titre, /composant|code/);
  assert.match(r.conseil, /BLE not active/);
});

test("l'erreur d'un pilote tirée d'OSError garde le code", () => {
  const r = expliquer({ type: 'BME280Error', message: '[Errno 19] ENODEV' });
  assert.match(r.titre, /Composant absent ou chemin introuvable \(code 19, ENODEV\)/);
  const eio = expliquer({ type: 'BME280Error', message: '[Errno 5] EIO' });
  assert.match(eio.titre, /composant ne répond pas \(code 5, EIO\)/);
});

test('un autre type : son nom et son message', () => {
  const r = expliquer({ type: 'BME280NotFound', message: 'no BME280 at 0x76' });
  assert.match(r.titre, /BME280NotFound/);
  assert.match(r.conseil, /no BME280 at 0x76/);
  assert.ok(expliquer({ type: 'AssertionError', message: '' }).conseil);
});

test("la fin d'un programme n'est pas une erreur : pas de conseil", () => {
  for (const type of ['KeyboardInterrupt', 'SystemExit']) {
    const r = expliquer({ type });
    assert.ok(r.titre);
    assert.equal('conseil' in r, false);
  }
});

// « steami.version » n'est dit absent qu'une fois steami trouvé : ici, peut-être le fichier
// joint au programme.
test("un fichier joint qui prend peut-être la place d'un module de la carte", () => {
  const type = 'ImportError';
  const message = "no module named 'steami.version'";
  const { conseil } = expliquer({ type, message, fichiers: ['main.py', 'steami.py'] });
  assert.match(conseil, /steami\.py/);
  assert.doesNotMatch(conseil, /c’est lui/);
  assert.doesNotMatch(expliquer({ type, message, fichiers: ['main.py'] }).conseil, /steami\.py/);
});

test("le __getattr__ d'un paquet de la carte donne le nom seul", () => {
  // steami/__init__.py lève AttributeError(nom) : "AttributeError: valeur".
  const r = expliquer({ type: 'AttributeError', message: 'valeur' });
  assert.equal(r.titre, 'Nom inconnu après un point : valeur');
  assert.match(r.conseil, /orthographe/);
  const autre = expliquer({ type: 'AttributeError', message: 'pas un nom ici' });
  assert.match(autre.titre, /AttributeError/);
});

test('import main tapé à la console : le conseil de tout module absent', () => {
  for (const lancement of [essai, envoi]) {
    const { titre, conseil } = erreurExpliquee({
      traceConsole: TRACE('"<stdin>", line 1, in <module>', "ImportError: no module named 'main'"),
      lancement,
    });
    assert.match(titre, /: main$/);
    assert.doesNotMatch(conseil, /sans y être copié/);
    assert.match(conseil, /orthographe du module/);
  }
});

test("le chemin d'un fichier, pour ENODEV seulement (extmod/vfs.c)", () => {
  const conseil = (message) => expliquer({ type: 'OSError', message }).conseil;
  assert.match(conseil('[Errno 19] ENODEV'), /branchement.*fichier.*chemin\.$/);
  assert.doesNotMatch(conseil('[Errno 5] EIO'), /chemin/);
});

test('un nom ou un message très long est coupé : il est entier dans la sortie', () => {
  const long = 'x'.repeat(3000);
  assert.ok(
    expliquer({ type: 'NameError', message: `name '${long}' isn't defined` }).titre.length < 100,
  );
  assert.ok(expliquer({ type: long, message: long }).titre.length < 100);
  assert.ok(expliquer({ type: 'MaPanne', message: long }).conseil.length < 300);
});

test('la ligne à montrer, quand elle est dans un fichier du lancement', () => {
  const dans = (lancement, cadre) => erreurExpliquee({ traceback: TRACE(cadre), lancement }).lien;
  assert.deepEqual(dans(essai, '"<stdin>", line 7, in <module>'), {
    projet: 'p1',
    fichier: 'main.py',
    ligne: 7,
  });
  assert.equal(dans(essai, '"/ram/capteurs.py", line 2').fichier, 'capteurs.py');
  assert.equal(dans(envoi, '"capteurs.py", line 2').fichier, 'capteurs.py');
  assert.equal(dans(envoi, '"main.py", line 2').fichier, 'main.py');
  // Lancé en mémoire, puis Ctrl-D : ce main.py est celui de la carte.
  assert.equal(dans(essai, '"main.py", line 2'), null);
  // Rien n'a été lancé d'ici.
  assert.equal(dans(undefined, '"main.py", line 2'), null);
});

test('une ligne tapée à la console : expliquée, jamais une ligne de main.py', () => {
  const r = erreurExpliquee({ traceConsole: TRACE('"<stdin>", line 1'), lancement: essai });
  assert.match(r.titre, /Nom inconnu/);
  assert.equal(r.lien, null);
});

test("rien à expliquer : pas d'erreur, un arrêt, la fin du programme", () => {
  assert.equal(erreurExpliquee({ traceback: null }), null);
  for (const fin of ['KeyboardInterrupt: ', 'SystemExit: ']) {
    const traceback = TRACE('"<stdin>", line 1', fin);
    assert.equal(erreurExpliquee({ traceback, lancement: essai }), null);
  }
});

// Un module de la carte, ou la console : pas de ligne à montrer.
test("le conseil ne parle pas d'une ligne qui n'est pas montrée", () => {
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

test('erreurExpliquee donne le type', () => {
  const r = erreurExpliquee({
    traceback: TRACE('"<stdin>", line 3, in <module>', 'SyntaxError: invalid syntax'),
    lancement: essai,
  });
  assert.equal(r.type, 'SyntaxError');
});

test("une variable locale sans valeur n'est pas un nom inconnu", () => {
  const r = erreurExpliquee({
    traceback: TRACE(
      '"<stdin>", line 3, in f',
      'NameError: local variable referenced before assignment',
    ),
    lancement: essai,
  });
  assert.equal(r.nom, undefined);
});

test('le nom inconnu, après un point ou dans un import', () => {
  const pour = (message) =>
    erreurExpliquee({
      traceback: TRACE('"<stdin>", line 3, in <module>', message),
      lancement: essai,
    });
  assert.equal(pour("AttributeError: 'Led' object has no attribute 'onn'").nom, 'onn');
  assert.equal(pour('AttributeError: Ledd').nom, 'Ledd');
  assert.equal(pour("ImportError: can't import name Ledd").nom, 'Ledd');
  assert.equal(pour("ImportError: no module named 'numpy'").nom, undefined);
});

test("les phrases de l'hôte remplacent celles du paquet", () => {
  const zero = { titre: 'Division by zero', conseil: 'Check the divisor.' };
  const r = creerExplications({ ...TEXTES_ERREURS, zero }).expliquer({ type: 'ZeroDivisionError' });
  assert.deepEqual(r, zero);
  assert.equal(expliquer({ type: 'ZeroDivisionError' }).titre, 'Division par zéro');
});

test('aucune phrase ne suppose un éditeur : ni bouton, ni projet', () => {
  const textes = (o) =>
    Object.values(o).flatMap((v) =>
      typeof v === 'object' ? textes(v) : [typeof v === 'function' ? v('x', 'y') : v],
    );
  for (const texte of textes(TEXTES_ERREURS)) {
    assert.doesNotMatch(texte, /Essayer|Envoyer|projet/);
  }
});
