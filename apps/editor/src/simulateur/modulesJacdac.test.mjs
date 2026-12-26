import assert from 'node:assert/strict';
import test from 'node:test';
import { lireProjet } from './lecture.mjs';
import { modulesDuProgramme, nomsDesModules } from './modulesJacdac.mjs';

const programme = (...textes) => textes.map((contenu, i) => ({ nom: `f${i}.py`, contenu }));
const modules = (...textes) => modulesDuProgramme(lireProjet(programme(...textes)));

test('a program without jacdac has no module, whatever it names', () => {
  assert.deepEqual(modules('slider = Slider()\nprint(devices())\n'), []);
  assert.deepEqual(modules('# from jacdac import Slider\nSlider()\n'), []);
});

test('one module of each kind that the program names', () => {
  assert.deepEqual(modules('from jacdac import RgbRing, Slider\na = RgbRing()\n'), [
    'Slider1',
    'RgbRing1',
  ]);
  assert.deepEqual(modules('import jacdac\nb = jacdac.KeycapButton()\n'), ['KeycapButton1']);
  assert.deepEqual(modules('from jacdac_slider import Slider\n'), ['Slider1']);
});

test('two when it makes two objects of a kind or chooses twice; never more', () => {
  assert.deepEqual(
    modules(
      'from jacdac import KeycapButton\ng = KeycapButton.choose("g")\nd = KeycapButton.choose("d")\n',
    ),
    ['KeycapButton1', 'KeycapButton2'],
  );
  assert.deepEqual(
    modules('from jacdac import Slider\na = Slider(0)\nb = Slider (1)\nc = Slider(2)\n'),
    ['Slider1', 'Slider2'],
  );
  assert.deepEqual(modules('from jacdac import Slider as S\na = S(0)\nb = S(1)\n'), [
    'Slider1',
    'Slider2',
  ]);
});

test('the other files of the project count, not the comments nor the texts', () => {
  assert.deepEqual(modules('import jeu\n', 'from jacdac import Slider\ns = Slider()\n'), [
    'Slider1',
  ]);
  assert.deepEqual(
    modules('"""Slider() Slider()"""\nfrom jacdac import Slider\ns = Slider()  # Slider()\n'),
    ['Slider1'],
  );
  assert.deepEqual(
    modulesDuProgramme(lireProjet([{ nom: 'notes.txt', contenu: 'from jacdac import Slider' }])),
    [],
  );
});

test('devices() without a module named: the 6 modules of kit A', () => {
  assert.deepEqual(modules('import jacdac\njacdac.devices()\n'), [
    'KeycapButton1',
    'RotaryButton1',
    'Slider1',
    'LightSensor1',
    'MagnetSensor1',
    'RgbRing1',
  ]);
  assert.deepEqual(modules('import jacdac\nbus = jacdac.get_bus()\n'), []);
});

test('devices() with a module of the catalogue: those named, not those of kit A', () => {
  const lus = (...textes) => modulesDuProgramme(lireProjet(programme(...textes)), { autres });
  const autres = ['Servo', 'Haptic'];
  const liste = 'from jacdac import devices\nprint(devices())\n';
  assert.deepEqual(lus('from jacdac import Servo, devices\ns = Servo()\ndevices()\n'), []);
  assert.deepEqual(lus('from jacdac import Servo\ns = Servo()\n', liste), [], 'in another file');
  assert.deepEqual(lus('from jacdac import Servo, Slider\nSlider()\n', liste), ['Slider1']);
  assert.equal(lus(liste).length, 6);
  assert.equal(lus('from jacdac import devices, Relay\ndevices()\n').length, 6, 'not there');
  assert.equal(lus(`Servo = 3\n${liste}`).length, 6, 'its own name');
});

test('the names of the panel: a number only when there are two of a kind', () => {
  assert.deepEqual(nomsDesModules(['Slider1', 'Slider2', 'RgbRing1']), {
    Slider1: 'Slider 1',
    Slider2: 'Slider 2',
    RgbRing1: 'RGB Ring',
  });
});
