import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explicationDe } from './explication.mjs';

const trace = (cadres, erreur) =>
  `Traceback (most recent call last):\r\n${cadres.map((c) => `  File ${c}\r\n`).join('')}${erreur}\r\n`;

test('une erreur du programme : le titre, le conseil et la ligne', () => {
  const r = explicationDe(
    trace(['"<stdin>", line 7, in <module>'], "NameError: name 'x' isn't defined"),
  );
  assert.equal(r.lieu, 'Ligne 7');
  assert.equal(r.titre, 'Nom inconnu : x');
  assert.match(r.conseil, /orthographe/);
});

test('une erreur dans un fichier annexe : son nom', () => {
  const cadres = ['"<stdin>", line 2, in <module>', '"/ram/pins.py", line 4, in lire'];
  const texte = trace(cadres, 'ZeroDivisionError: divide by zero');
  assert.equal(explicationDe(texte, [{ nom: 'pins.py', contenu: '' }]).lieu, 'Ligne 4 de pins.py');
});

test("une erreur dans un module de la carte : la ligne du programme qui l'appelle", () => {
  const cadres = ['"<stdin>", line 3, in <module>', '"bme280/device.py", line 88, in __init__'];
  const r = explicationDe(trace(cadres, 'OSError: [Errno 19] ENODEV'));
  assert.equal(r.lieu, 'Ligne 3');
  assert.match(r.titre, /Composant absent/);
});

test('une commande « >>> » : expliquée, sans ligne du programme', () => {
  const r = explicationDe(
    trace(['"<console>", line 1, in <module>'], "NameError: name 'y' isn't defined"),
  );
  assert.equal(r.titre, 'Nom inconnu : y');
  assert.equal(r.lieu, null);
  const syntaxe = explicationDe(trace(['"<console>", line 1'], 'SyntaxError: invalid syntax'));
  assert.doesNotMatch(syntaxe.conseil, /ligne indiquée/);
});

test("rien à expliquer : pas d'erreur, ou un arrêt", () => {
  assert.equal(explicationDe(null), null);
  assert.equal(explicationDe(trace(['"<stdin>", line 1'], 'KeyboardInterrupt: ')), null);
});

test("les phrases ne parlent pas des boutons de l'éditeur", () => {
  const texte = trace(['"<stdin>", line 1, in <module>'], "ImportError: no module named 'pins'");
  const { conseil } = explicationDe(texte, [{ nom: 'pins.py', contenu: '' }]);
  assert.match(conseil, /pins\.py.*relancer le programme/);
  assert.doesNotMatch(conseil, /«|projet/);
});
