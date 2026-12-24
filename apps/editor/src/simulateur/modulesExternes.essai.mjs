// The Jacdac modules of the page with the real engine, in its worker, and the real library: the
// class of the module is in the program, as an author writes it (page.banc.mjs).
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { nouvelAir } from './banc.mjs';
import { ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);

const ANGLE = 0x02;
const hex = (id) => id.map((octet) => octet.toString(16).padStart(2, '0')).join('');

const CLASSE = `from time import sleep_ms, ticks_diff, ticks_ms
from jacdac import Module, Service
class Bras(Service):
    CLASS = 0x12FC9103
class Servo(Module):
    _SERVICES = (Bras,)
    _NAME = 'Servo'
    def angle(self):
        lu = self._services[0].get(${ANGLE}) if self._bind() else None
        return lu[0] if lu else None
    def set_angle(self, angle):
        if self._bind():
            self._services[0].set(${ANGLE}, bytes((angle,)))
servo = Servo()
`;

function ouvrir() {
  const page = ouvrirPage({ air: nouvelAir() });
  const ecritures = [];
  const poser = (angle = 90, plus = {}) =>
    page.externes.poser(
      {
        ...{ nom: 'Servo', produit: 918447378, ...plus },
        services: [{ classe: 0x12fc9103, registres: [[ANGLE, [angle], true]] }],
      },
      { surEcriture: (service, numero, octets) => ecritures.push(octets[0]) },
    );
  const angle = () => page.externes.etat()[0].services[0].registres[0][1][0];
  return Object.assign(page, { poser, ecritures, angle });
}

test('a program reads what the page changes while it sleeps', async () => {
  const page = ouvrir();
  const cle = page.poser();
  page.lancer(`${CLASSE}print('debut', servo.angle())
while servo.angle() != 50:
    sleep_ms(20)
print('fin', servo.angle())
`);
  await page.attendreSortie('debut 90\n');
  for (let i = 0; i <= 50; i++) page.externes.changer(cle, 0, ANGLE, [i]);
  await page.attendreFin('normale');
  await page.attendreSortie('fin 50\n');
  assert.deepEqual(page.ecritures, []);
  assert.equal(page.angle(), 50);
});

test('a write is told while the program goes on sleeping', async () => {
  const page = ouvrir();
  page.poser();
  // The last ones come less than an image after the first one.
  page.lancer(`${CLASSE}for i in range(1, 11):
    servo.set_angle(i)
print('ecrit')
sleep_ms(15000)
`);
  await page.attendreSortie('ecrit\n');
  await page.attendre(() => page.ecritures.at(-1) === 10, 'the last write');
  assert.equal(page.simulateur.etat, 'execution');
});

test('a program that writes at its end is heard: finally, after Arrêter', async () => {
  const page = ouvrir();
  page.poser();
  page.lancer(`${CLASSE}try:
    servo.set_angle(120)
    print('pret')
    while True:
        sleep_ms(1000)
finally:
    for i in range(20, -1, -1):
        servo.set_angle(i)
`);
  await page.attendreSortie('pret\n');
  page.simulateur.arreter();
  await page.attendre(() => page.simulateur.etat === 'pret', 'ready');
  assert.equal(page.ecritures[0], 120);
  assert.equal(page.ecritures.at(-1), 0);
  assert.equal(page.angle(), 0);
});

test('a line typed in the console finds the module as the program left it', async () => {
  const page = ouvrir();
  const cle = page.poser();
  page.lancer(`${CLASSE}servo.set_angle(33)\n`);
  await page.attendreFin('normale');
  page.simulateur.commander("'lu', servo.angle()");
  await page.attendreSortie("('lu', 33)\n");
  await page.attendre(() => page.simulateur.etat === 'pret', 'ready');
  // Changed between two lines; long after, the module is still there.
  page.externes.changer(cle, 0, ANGLE, [44]);
  await pause(2500);
  page.simulateur.commander("'puis', servo.angle()");
  await page.attendreSortie("('puis', 44)\n");
  assert.doesNotMatch(page.sortie, /J01/);
  assert.equal(page.angle(), 44);
});

test('an engine loaded in advance gets the state of the moment when it starts', async () => {
  const page = ouvrir();
  const cle = page.poser();
  page.lancer(`${CLASSE}servo.set_angle(33)\nprint('un')\n`);
  await page.attendreFin('normale');
  await pause(300); // the next engine is loaded meanwhile
  assert.equal(page.angle(), 33);
  page.lancer(`${CLASSE}print('deux', servo.angle())\n`);
  await page.attendreFin('normale');
  await page.attendreSortie('deux 33\n');
  page.externes.changer(cle, 0, ANGLE, [55]);
  page.lancer(`${CLASSE}print('trois', servo.angle())\n`);
  // Just after "Essayer".
  page.externes.changer(cle, 0, ANGLE, [66]);
  await page.attendreFin('normale');
  await page.attendreSortie('trois 66\n');
});

test('a module taken away while the program holds it: J01, and it goes on', async () => {
  const page = ouvrir();
  const cle = page.poser();
  page.lancer(`${CLASSE}print('pret', servo.angle())
while servo.is_connected():
    sleep_ms(50)
print('parti', servo.angle())
`);
  await page.attendreSortie('pret 90\n');
  page.externes.retirer(cle);
  await page.attendreFin('normale');
  await page.attendreSortie('parti None\n');
  assert.match(page.sortie, /Servo: not on the Jacdac bus \(J01\)\nparti None\n$/);
});

test('unplugged then plugged again while the program runs: its first values, under both ids', async () => {
  const page = ouvrir();
  const cle = page.poser(90, { appareils: 2 });
  page.lancer(`${CLASSE}import jacdac
autre = Servo(1)
servo.set_angle(7)
jacdac.devices()  # with kit A, that comes before
print('ids', servo.angle(), autre.angle())
while servo.is_connected():
    sleep_ms(50)
print('parti')
while not (servo.is_connected() and autre.is_connected()):
    sleep_ms(50)
print('revenu', servo.angle(), autre.angle())
`);
  await page.attendreSortie('ids 7 7\n');
  const [premier, second] = page.externes.etat()[0].appareils.map(({ id }) => hex(id));
  assert.ok(page.sortie.includes(`\n${premier} Servo\n${second} Servo\nids`), page.sortie);
  page.externes.brancher(cle, false);
  await page.attendreSortie('parti\n');
  page.externes.brancher(cle, true);
  await page.attendreFin('normale');
  await page.attendreSortie('revenu 90 90\n');
});
