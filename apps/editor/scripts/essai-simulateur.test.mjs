import assert from 'node:assert/strict';
import test from 'node:test';
import { messageNonSimule } from '../src/simulateur/nonSimules.mjs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  fonctionsManquantes,
  juger,
  lireScenarios,
  modulesManquants,
  nonSimulesDeMachine,
  rapport,
} from './essai-simulateur.mjs';

const projet = (fichiers) =>
  Object.entries(typeof fichiers === 'string' ? { 'main.py': fichiers } : fichiers).map(
    ([nom, contenu]) => ({ nom, contenu }),
  );
const manquantes = (fichiers) => fonctionsManquantes(projet(fichiers), ['UART', 'RTC']);

test('a program that only uses simulated functions misses nothing', () => {
  assert.deepEqual(
    manquantes(`import time
from machine import Pin, Timer
from steami import Buttons, Light, Screen, Steami, tone
from steami_screen import RED
Steami.bme280().temperature()
`),
    [],
  );
});

test('the functions of machine and the modules are found, however they are named', () => {
  assert.deepEqual(manquantes('from machine import (\n    Pin,\n    UART,\n)\n'), ['UART']);
  assert.deepEqual(
    manquantes('from machine import (\n    Pin,  # a, b\n    UART,\n)  # noqa: E402\n'),
    ['UART'],
  );
  assert.deepEqual(manquantes('from machine import UART as U, Pin\n'), ['UART']);
  assert.deepEqual(manquantes('import machine\nmachine.UART(1)\n'), ['UART']);
  assert.deepEqual(manquantes('import dht as capteur\n'), ['dht']);
  assert.deepEqual(manquantes('import machine as m\nm.UART(m.Pin("P0"))\n'), ['UART']);
  assert.deepEqual(manquantes('def f():\n    from machine import RTC, UART\n'), ['RTC', 'UART']);
});

test('a name in a comment, a text or another object is not a use', () => {
  assert.deepEqual(manquantes('# from machine import UART\nx = "UART"\nrobot.UART = 1\n'), []);
});

test('a driver counts for the function that it gives', () => {
  assert.deepEqual(manquantes('from steami import Steami as S\nconfig = S.config()\n'), []);
  assert.deepEqual(manquantes('from daplink_flash import DaplinkFlash\n'), []);
  assert.deepEqual(manquantes('from jacdac_slider import Slider\n'), []);
  assert.deepEqual(manquantes('from steami import Radio\nimport aioble, bluetooth\n'), []);
});

test('the Bluetooth connections are simulated, not pairing nor L2CAP', () => {
  const avecAioble = (code) => manquantes(`import aioble\nimport bluetooth\n${code}`);
  assert.deepEqual(avecAioble('aioble.scan(500)\nawait aioble.advertise(100)\n'), []);
  assert.deepEqual(avecAioble('aioble.register_services(aioble.Service(u))\n'), []);
  assert.deepEqual(avecAioble('c = await r.device.connect(timeout_ms=5000)\n'), []);
  assert.deepEqual(avecAioble('await c.pair(bond=True)\n'), ['pair']);
  // In a file of the project.
  assert.deepEqual(
    manquantes({ 'main.py': 'import uart\n', 'uart.py': 'import bluetooth\nb.gap_pair(0)\n' }),
    ['gap_pair'],
  );
  // Without Bluetooth, another pair.
  assert.deepEqual(manquantes('chaussures.pair()\n'), []);
});

test('every file of the project counts, and wins over a module of the same name', () => {
  assert.deepEqual(manquantes({ 'main.py': 'import robot\n', 'robot.py': 'import dht\n' }), [
    'dht',
  ]);
  assert.deepEqual(manquantes({ 'main.py': 'import jacdac\njacdac.UART\n', 'jacdac.py': '' }), []);
});

test('the names of machine come from the machine.py of the simulator', () => {
  const source =
    'class _NonSimule:\n    pass\n\nPWM = _NonSimule("PWM")\nmem8 = _NonSimule("mem8")\n';
  assert.deepEqual(nonSimulesDeMachine(source), ['PWM', 'mem8']);
  assert.throws(() => nonSimulesDeMachine('class Pin:\n    pass\n'), /machine\.py/);
});

test('the Jacdac modules that nobody plugs: neither kit A nor an extension of the site', () => {
  const fichiersLib = {
    ...{ '/lib/jacdac_servo.py': '', '/lib/jacdac_relay.py': '', '/lib/jacdac_envsensor.py': '' },
    ...{ '/lib/jacdac_slider.py': '', '/lib/jacdac_sensor.py': '' },
  };
  const programme = projet(
    'from jacdac import EnvSensor, Relay, Servo, Slider, Unknown, get_bus, sensor\n',
  );
  const servo = { id: 'servo', branchements: ['jacdac'], utile: { classes: ['Servo'] } };
  const manquants = (catalogue) => modulesManquants(programme, { fichiersLib, catalogue });
  assert.deepEqual(manquants([servo]), ['EnvSensor', 'Relay']);
  // The day the module exists, the example does not wait for it any more.
  assert.deepEqual(
    manquants([servo, { ...servo, utile: { classes: ['EnvSensor', 'Relay'] } }]),
    [],
  );
  assert.deepEqual(
    modulesManquants(projet('from steami import Servo\n'), { fichiersLib, catalogue: [] }),
    [],
  );
});

const TRACE = 'Traceback (most recent call last):\n  File "main.py", line 3, in <module>\n';

test('an example that ends, or still runs, without an error passes', () => {
  assert.deepEqual(juger('io/led', { raison: 'normale', texte: 'ok\n' }), { verdict: 'reussi' });
  assert.deepEqual(juger('io/led', { raison: null, texte: '' }), { verdict: 'reussi' });
});

test('an error is a failure, even when the program goes on', () => {
  const erreur = 'ValueError: x';
  const attendu = { verdict: 'echec', erreur };
  assert.deepEqual(juger('io/led', { raison: 'erreur', texte: `${TRACE}${erreur}\n` }), attendu);
  assert.deepEqual(juger('io/led', { raison: null, texte: `a\n${TRACE}${erreur}\nb\n` }), attendu);
});

test('an end without a traceback, or a worker that stops, is a failure too', () => {
  assert.deepEqual(
    juger('io/led', { raison: 'erreur', texte: 'a\nLe simulateur s’est arrêté\n' }),
    {
      verdict: 'echec',
      erreur: 'Le simulateur s’est arrêté',
    },
  );
  assert.deepEqual(juger('io/led', { raison: null, texte: '', panne: 'RangeError' }), {
    verdict: 'echec',
    erreur: 'RangeError',
  });
});

test('a component that does not answer is a failure, not one that the V1c does not have', () => {
  const absent = '[STeaMi] Distance: the VL53L1X did not answer. (E10)';
  assert.deepEqual(juger('io/led', { raison: null, texte: `${absent}\n` }), {
    verdict: 'echec',
    erreur: absent,
  });
  const v1ab = '[STeaMi] Light: this STeaMi is a V1c. (E20)\n';
  assert.equal(juger('io/led', { raison: null, texte: v1ab }).verdict, 'reussi');
});

test('a Power module that is missing is a failure, the simulated modules go on without it', () => {
  const ligne = '[STeaMi] Relay: plug in the Jacdac Power module (J05)';
  assert.deepEqual(juger('a', { raison: null, texte: `Contact\n${ligne}\nContact\n` }), {
    ...{ verdict: 'echec', erreur: ligne },
  });
});

test('a scenario that fails is a failure, after an error of the program', () => {
  const scenario = 'step 2 {"texte":"ok"}: not seen in 5000 ms';
  assert.deepEqual(juger('io/led', { raison: null, texte: '', scenario }), {
    verdict: 'echec',
    erreur: scenario,
  });
  const texte = `${TRACE}ValueError: x\n`;
  assert.deepEqual(juger('io/led', { raison: 'erreur', texte, scenario }), {
    verdict: 'echec',
    erreur: 'ValueError: x',
  });
});

test('the scenarios come from every file of the folder, each example once', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'scenarios-'));
  const ecrire = (nom, texte) => writeFile(join(dossier, nom), `export default ${texte};\n`);
  const url = pathToFileURL(`${dossier}/`);
  try {
    await ecrire('io.mjs', "{ 'io/led': [{ led: 'rouge' }] }");
    await ecrire('ecran.mjs', "{ 'ecran/texte': [{ texte: 'a' }, { fin: true }] }");
    await writeFile(join(dossier, 'lisez-moi.txt'), 'not a scenario');
    assert.deepEqual(await lireScenarios(url), {
      'ecran/texte': [{ texte: 'a' }, { fin: true }],
      'io/led': [{ led: 'rouge' }],
    });
    await ecrire('io2.mjs', "{ 'io/led': [{ fin: true }] }");
    await assert.rejects(lireScenarios(url), /io2\.mjs: io\/led has two scenarios/);
    await rm(join(dossier, 'io2.mjs'));
    await ecrire('vide.mjs', "{ 'io/vide': [] }");
    await assert.rejects(lireScenarios(url), /vide\.mjs: io\/vide: a scenario with no step/);
  } finally {
    await rm(dossier, { recursive: true });
  }
});

test('a function that only the run finds missing is counted with the others', () => {
  const texte = `${TRACE}OSError: ${messageNonSimule('input')}\n`;
  assert.deepEqual(juger('io/led', { raison: 'erreur', texte }), {
    verdict: 'manque',
    nom: 'input',
  });
});

test('a failure that is expected has its reason, and must still happen', () => {
  const id = 'communication/bme280-externe';
  const texte = `${TRACE}BME280NotFound: BME280 not found at address 0x77\n`;
  const { verdict, raison } = juger(id, { raison: 'erreur', texte });
  assert.equal(verdict, 'attendu');
  assert.match(raison, /second BME280/);
  assert.equal(juger(id, { raison: 'erreur', texte: `${TRACE}NameError: x\n` }).verdict, 'echec');
  assert.deepEqual(juger(id, { raison: 'normale', texte: '' }), {
    verdict: 'echec',
    erreur: 'it runs now: take it out of ECHECS_ATTENDUS',
  });
});

test('the report counts each missing function, and the examples that only miss it', () => {
  const texte = rapport([
    { id: 'io/led', verdict: 'reussi' },
    { id: 'io/panne', verdict: 'echec', erreur: 'ValueError: x' },
    { id: 'a/natif', verdict: 'attendu', erreur: 'SyntaxError: y', raison: 'ARM code' },
    { id: 'ssd1327/b', verdict: 'autre', revisions: ['V1a', 'V1b'] },
    { id: 'j/relais', verdict: 'module', modules: ['Relay'] },
    { id: 'j/serre', verdict: 'reussi', sans: ['EnvSensor'] },
    { id: 'r/deux', verdict: 'manque', noms: ['Distance', 'Radio'] },
    { id: 'r/un', verdict: 'manque', noms: ['Radio'] },
  ]);
  assert.equal(
    texte,
    `8 examples: 2 passed, 1 failed, 1 failed as expected, 2 not simulated, 1 without their module, 1 not for the V1c

Failed:
  io/panne: ValueError: x

Failed as expected:
  a/natif: SyntaxError: y (ARM code)

Not simulated, by missing function (examples that use it, those that only miss it):
  Radio: 2, 1
    r/deux, r/un
  Distance: 1, 0
    r/deux

Jacdac module not simulated, not run:
  j/relais (Relay)

Passed without a Jacdac module that is not simulated:
  j/serre (EnvSensor)

Not for the V1c, not run:
  ssd1327/b (V1a, V1b)
`,
  );
});
