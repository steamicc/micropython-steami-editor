import assert from 'node:assert/strict';
import test from 'node:test';
import { lireProjet } from './lecture.mjs';

const lire = (contenu) => lireProjet([{ nom: 'main.py', contenu }])[0];

test('the calls of a program, with what they are asked of and their first argument', () => {
  const { appels } = lire(
    'x = Slider()\nb = jacdac.KeycapButton.choose("g")\nr().set_group(0x1F, 2)\nf(G)\nf(g + 1)\n# non()\n',
  );
  assert.deepEqual(appels, [
    { nom: 'Slider', sur: null, argument: null },
    { nom: 'choose', sur: 'KeycapButton', argument: null },
    { nom: 'set_group', sur: null, argument: { nombre: 31 } },
    { nom: 'r', sur: null, argument: null },
    { nom: 'f', sur: null, argument: { nom: 'G' } },
    { nom: 'f', sur: null, argument: null },
  ]);
});

test('its imports by their real name, its constants, the names written in its code', () => {
  const lu = lire(
    'import machine as m\nfrom steami import Radio as R\nm.UART(1)\nG = 3\nG = f()\nrobot.pas = "Slider"\n',
  );
  assert.deepEqual(lu.modules, ['machine', 'steami']);
  assert.deepEqual(lu.classes.includes('Radio'), true);
  assert.deepEqual(lu.chemins, ['machine', 'steami', 'steami.Radio', 'machine.UART']);
  assert.deepEqual(lu.attributs, ['UART', 'pas']);
  assert.deepEqual([...lu.constantes], [['G', [3, null]]]);
  assert.ok(lu.noms.has('robot') && lu.noms.has('pas') && !lu.noms.has('Slider'));
});

test('a file is read once for all those who ask, and again when it changes', () => {
  const autre = { nom: 'robot.py', contenu: 'y = 2' };
  const [a, b] = lireProjet([{ nom: 'main.py', contenu: 'x = 1' }, autre]);
  assert.equal(lireProjet([{ nom: 'main.py', contenu: 'x = 1' }, autre])[0], a);
  const suite = lireProjet([{ nom: 'main.py', contenu: 'x = 12' }, autre]);
  assert.notEqual(suite[0], a);
  assert.equal(suite[1], b);
  assert.deepEqual(lireProjet([{ nom: 'notes.txt', contenu: 'x = 1' }]), []);
});
