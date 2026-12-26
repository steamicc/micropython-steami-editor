import assert from 'node:assert/strict';
import test from 'node:test';
import { compterObjets, lireProgramme } from './capteursUtilises.mjs';

const lire = (...contenus) =>
  lireProgramme(contenus.map((contenu, i) => ({ nom: `m${i}.py`, contenu })));
const utilises = (...contenus) => lire(...contenus).capteurs;

test('a program uses the sensors whose class of steami it names', () => {
  assert.deepEqual(utilises('from steami import Temperature\nt = Temperature()'), ['temperature']);
  // Being written.
  assert.deepEqual(utilises('from steami import Humidity'), ['humidite']);
  assert.deepEqual(utilises('from steami import Pressure as P\np = P()'), ['pression']);
  assert.deepEqual(utilises('import steami\np = steami.Pressure()'), ['pression']);
  assert.deepEqual(utilises('import steami as s\nprint(s.Humidity().read())'), ['humidite']);
  assert.deepEqual(utilises('from steami import *\nt = Temperature()'), ['temperature']);
});

test('a program that takes the driver of a sensor uses it, without steami', () => {
  const inclinaison = ['tangage', 'roulis', 'retourner', 'secousse', 'chute'];
  const mouvement =
    'from ism330dl import ISM330DL\nfrom machine import I2C\nISM330DL(I2C("I2CINT"))';
  assert.deepEqual(utilises(mouvement), inclinaison);
  assert.deepEqual(utilises('from vl53l1x import VL53L1X'), ['distance']);
  assert.deepEqual(
    utilises('from lis2mdl import LIS2MDL'),
    utilises('from steami import Magnetometer'),
  );
  assert.deepEqual(utilises('import im34dt05'), utilises('from steami import Microphone'));
  assert.deepEqual(utilises('from bq27441 import BQ27441'), ['batterie', 'enCharge']);
  // Whatever part of the module it imports.
  assert.deepEqual(utilises('from bme280.const import FILTER_16'), [
    'temperature',
    'humidite',
    'pression',
  ]);
  // What it names stays what is written.
  assert.deepEqual(lire('from vl53l1x import VL53L1X').noms.classes, []);
  // Neither its name in a text, nor the driver of the screen.
  assert.deepEqual(utilises('print("vl53l1x")\nimport gc9a01'), []);
});

test('neither a text, nor a comment, nor a name of the student is a sensor', () => {
  assert.deepEqual(utilises('# from steami import Temperature\nprint("Temperature")'), []);
  assert.deepEqual(utilises('class Temperature:\n    pass\nt = Temperature()'), []);
  assert.deepEqual(utilises('from capteur import Temperature\nt = Temperature()'), []);
  assert.deepEqual(utilises('from steami import Screen\nTemperature = 3'), []);
  assert.deepEqual(utilises('from steami import *\nx = 1'), []);
});

test('every Python file of the project counts, in the order of the panel', () => {
  const pression = 'from steami import Pressure';
  const temperature = 'def lire():\n    from steami import Temperature\n    return Temperature()';
  assert.deepEqual(utilises(pression, temperature, pression), ['temperature', 'pression']);
  assert.deepEqual(lireProgramme([{ nom: 'notes.txt', contenu: pression }]).capteurs, []);
});

test('a program being typed does not break the reading', () => {
  assert.deepEqual(utilises('from steami import Temperature, \nt = Temperature('), ['temperature']);
});

test('a pad gives the four wires to GND of the pads', () => {
  assert.deepEqual(utilises('from steami import Pad, PAD_P24\np = Pad(PAD_P24)'), [
    'masseP24',
    'masseP25',
    'masseP28',
    'masseP29',
  ]);
});

test('a program uses the radio by steami.Radio, bluetooth or aioble', () => {
  const radio = (...contenus) => lire(...contenus).radio;
  assert.equal(radio('from steami import Radio\nr = Radio()\nr.receive()'), true);
  assert.equal(radio('import steami\nr = steami.Radio()'), true);
  assert.equal(radio('import aioble.central'), true);
  assert.equal(radio('def f():\n    import bluetooth as b'), true);
  assert.equal(radio('import ubluetooth'), true);
  assert.equal(radio('print(1)', 'from aioble import scan'), true, 'in a module of the project');
  assert.equal(radio('# import bluetooth\nprint("Radio")\nfrom steami import Led'), false);
  assert.equal(radio('class Radio:\n    pass\nr = Radio()'), false);
});

test('what a program names, for the devices that it needs', () => {
  assert.deepEqual(lire('from steami import Radio\nr = Radio()').noms, {
    classes: ['Radio'],
    fonctions: ['Radio'],
    modules: ['steami'],
    jacdac: [],
  });
  assert.deepEqual(lire('import aioble').noms, {
    ...{ classes: [], fonctions: [], modules: ['aioble'], jacdac: [] },
  });
  assert.deepEqual(lire('print(1)').noms, {
    ...{ classes: [], fonctions: ['print'], modules: [], jacdac: [] },
  });
  // Called, whatever the object; not only named, nor in a text.
  assert.deepEqual(
    lire(
      'aioble.register_services(s)',
      '# gap_scan()\nble().gatts_register_services((a,))\nf = ble.gap_connect\nprint("x()")',
    ).noms.fonctions,
    ['register_services', 'gatts_register_services', 'ble', 'print'],
  );
  // A module of the project counts: that of the Xiaomi thermometers comes with its example.
  assert.deepEqual(lire('from xiaomi_ble import decode', 'import math').noms.modules, [
    'xiaomi_ble',
    'math',
  ]);
});

test('a program names the Jacdac modules, and writes the file of the USB drive', () => {
  const lu = (contenu) => {
    const { jacdac, fichierUsb } = lireProgramme([{ nom: 'main.py', contenu }]);
    return { jacdac, fichierUsb };
  };
  assert.deepEqual(lu('from jacdac import Slider\n'), { jacdac: true, fichierUsb: false });
  for (const contenu of [
    'from steami import UsbFile\nf = UsbFile()\n',
    'import steami\nsteami.UsbFile()\n',
    'from steami import Steami\nSteami.daplink_flash().clear_flash()\n',
    'from daplink_flash import DaplinkFlash\n',
  ]) {
    assert.deepEqual(lu(contenu), { jacdac: false, fichierUsb: true }, contenu);
  }
});

test('the names that a program takes from jacdac', () => {
  const noms = (...contenus) => lire(...contenus).noms.jacdac;
  assert.deepEqual(noms('from jacdac import Servo\nServo().set_angle(90)\n'), ['Servo']);
  assert.deepEqual(noms('from jacdac import (\n    Servo as S,\n    Slider,\n)\n'), [
    'Servo',
    'Slider',
  ]);
  assert.deepEqual(noms('import jacdac\ns = jacdac.Servo()\nprint(jacdac.devices())\n'), [
    'Servo',
    'devices',
  ]);
  assert.deepEqual(noms('import jacdac as j\nj.Servo.choose("a").set_angle(3)\n'), ['Servo']);
  assert.deepEqual(noms('from jacdac_servo import Servo\n'), ['Servo']);
  assert.deepEqual(noms('def f():\n    from jacdac import Servo\n', 'import jacdac\n'), ['Servo']);
  assert.deepEqual(noms('def f():\n    from jacdac import *\n    Servo()\n'), ['Servo']);
  // Any name that the program does not give itself may come from there.
  assert.deepEqual(noms('from jacdac import *\na = 90\nservo = Servo()\nservo.set_angle(a)\n'), [
    'Servo',
  ]);
  for (const contenu of [
    '# from jacdac import Servo\nServo()\n',
    'import jacdac\nprint("jacdac.Servo")\n',
    'from robot import Servo\nimport jacdac\n',
    'class Servo:\n    pass\nServo()\n',
  ]) {
    assert.deepEqual(noms(contenu), [], contenu);
  }
});

test('the objects that a program makes of a class', () => {
  const compter = (...contenus) =>
    compterObjets(contenus.map((contenu, i) => ({ nom: `m${i}.py`, contenu }))).Haptic;
  const haptic = 'from jacdac import Haptic\n';
  assert.equal(compter(`${haptic}a = Haptic(0)`, `${haptic}b = Haptic.choose()`), 2);
  assert.equal(compter('import jacdac\na = jacdac.Haptic(0)\nb = jacdac.Haptic(1)'), 2);
  assert.equal(compter(`${haptic}Haptic(0)\nHaptic(1)\nHaptic(2)`), 2, 'two at most');
  assert.equal(compter(`${haptic}t = [Haptic(i) for i in range(2)]`), 1);
  assert.equal(compter(haptic), 1, 'being written');
  const h = 'from jacdac import Haptic as H\n';
  assert.equal(compter(`${h}a = H(0)\nb = H.choose("b")`), 2, 'under another name');
  assert.equal(compter(`${h}H(0)`, 'def H(n):\n    pass\nH(1)'), 1, 'in its file only');
  assert.equal(compter('import jacdac\n# jacdac.Haptic(0)') ?? 0, 0);
  assert.equal(compter('def Haptic(n):\n    pass\nHaptic(0)') ?? 0, 0, 'not of jacdac');
});
