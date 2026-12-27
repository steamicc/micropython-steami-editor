import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES_ERREURS } from '@steamicc/board-connection/erreurs';
import { TEXTES } from '../textes/fr.mjs';
import { erreurExpliquee, expliquer } from './explications.mjs';

// What is recognised is tested in the package, erreurs.test.mjs. Here: what the editor says in
// its own words, and the names that the simulator does not have.
const TRACE = (cadre, erreur) =>
  `Traceback (most recent call last):\r\n  File ${cadre}\r\n${erreur}\r\n`;
const essai = { projet: 'p1', fichiers: ['main.py', 'capteurs.py'], enMemoire: true };

test('every sentence of the package is there', () => {
  const cles = (o, debut = '') =>
    Object.entries(o).flatMap(([cle, v]) =>
      typeof v === 'object' ? cles(v, `${debut}${cle}.`) : [`${debut}${cle}`],
    );
  assert.deepEqual(cles(TEXTES.erreurs).sort(), cles(TEXTES_ERREURS).sort());
});

test('a name missing in an import: the file of the project', () => {
  const { conseil } = expliquer({ type: 'ImportError', message: "can't import name Scren" });
  assert.match(conseil, /fichier du projet/);
});

test('a name missing in a module: its name is not in the message', () => {
  const type = 'AttributeError';
  const { conseil } = expliquer({ type, message: "'module' object has no attribute 'Screen'" });
  assert.match(conseil, /orthographe.*fichier du projet.*module de la carte/);
  const objet = expliquer({ type, message: "'Screen' object has no attribute 'titre'" });
  assert.doesNotMatch(objet.conseil, /fichier du projet/);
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
