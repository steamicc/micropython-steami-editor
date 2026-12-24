import assert from 'node:assert/strict';
import test from 'node:test';
import { lireProgramme as lireDansLEditeur } from '../src/simulateur/capteursUtilises.mjs';
import { lireProgramme } from './lecture.mjs';

const lire = (contenu) => lireProgramme([{ nom: 'main.py', contenu }]);

test('what the editor reads, without the names, and the sound: what the page asks for', () => {
  const fichiers = [
    { nom: 'main.py', contenu: 'from steami import Temperature, tone\nimport aide\ntone(440)\n' },
    { nom: 'aide.py', contenu: 'import jacdac\nfrom jacdac import KeycapButton\n' },
    { nom: 'notes.txt', contenu: 'from steami import Pressure' },
  ];
  const { noms, ...attendu } = lireDansLEditeur(fichiers);
  assert.ok(noms);
  assert.deepEqual(lireProgramme(fichiers), { ...attendu, son: true });
  assert.deepEqual(Object.keys(lireProgramme(fichiers)).sort(), [
    ...['capteurs', 'fichierUsb', 'jacdac', 'modulesJacdac', 'radio', 'son'],
  ]);
});

for (const programme of [
  'from steami import tone\ntone(440, 200)',
  'from steami import tone as bip\nbip(440)',
  'import steami\nsteami.tone(440)',
  'import steami as s\ns.tone(440)',
  'from steami import *\ntone(440)',
  'from steami import buzzer\nbuzzer.tone(440)',
  'from steami.buzzer import tone\ntone(440)',
  'import steami.buzzer\nsteami.buzzer.tone(440)',
]) {
  test(`it plays a sound: ${JSON.stringify(programme)}`, () => {
    assert.equal(lire(programme).son, true);
  });
}

for (const programme of [
  'from steami import Screen\nScreen().begin()',
  'from steami import no_tone\nno_tone()',
  '# tone(440)\nprint("tone")',
  'def tone(hz):\n    pass\ntone(440)',
  'from steami import *\nprint(1)',
  'from son import tone\ntone(440)',
]) {
  test(`it plays none: ${JSON.stringify(programme)}`, () => {
    assert.equal(lire(programme).son, false);
  });
}
