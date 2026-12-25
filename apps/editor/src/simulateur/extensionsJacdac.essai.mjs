// The Jacdac modules of an extension, with all that is real but the browser: the harness, in a
// worker, the page (page.banc.mjs), the engine in its own worker, and the library.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setEnvironmentData } from 'node:worker_threads';
import { nouvelAir } from './banc.mjs';
import { ledsDe } from './extensions/leds.mjs';
import { trouver } from './extensions/panneau.mjs';
import { ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);

const ANGLE = 0x02;

const CLASSE = `from struct import pack, unpack
from time import sleep_ms, ticks_diff, ticks_ms
from jacdac import Module, Service
class Bras(Service):
    CLASS = 0x12FC9103
class Servo(Module):
    _SERVICES = (Bras, Bras)
    _NAME = 'Servo'
    def _configure(self):  # the library gives the first service of a class
        self._services[1]._index = self._services[0]._index + 1
    def angle(self, sortie=0):
        lu = self._services[sortie].get(${ANGLE}) if self._bind() else None
        return unpack('<i', lu)[0] / 65536 if lu else None
    def set_angle(self, angle, sortie=0):
        if self._bind():
            self._services[sortie].set(${ANGLE}, pack('<i', int(angle * 65536)))
servo = Servo()
`;

// Two servos, each on its line of the panel. corps: what more it does.
const extension = (corps = '', branchements = ['jacdac']) => `export default {
  interface: 2, nom: 'Servo', branchements: ${JSON.stringify(branchements)},
  demarrer({ jacdac, panneau, radio }) {
    const module = jacdac.brancher({ produit: 918447378, services: ['servo', 'servo'] });
    const [un, deux] = module.services;
    panneau.decrire([
      { type: 'valeur', id: 'bras1', nom: 'Sortie 1' }, { type: 'valeur', id: 'bras2', nom: 'Sortie 2' },
      { type: 'ligne', id: 'l' },
      { type: 'bouton', id: 'agir', nom: 'Agir', action: () => agir() },
    ]);
    module.services.forEach((s, i) =>
      s.surEcriture('angle', (degres) => panneau.changer('bras' + (i + 1), { valeur: degres })));
    let agir = () => {};
    ${corps}
  },
};`;

const ouvrir = () => ouvrirPage({ air: nouvelAir() });
const bras = (appareil, n) => trouver(appareil.controles, `bras${n}`).valeur;

test('an extension blocked for 2 s: its module answers all the same', async () => {
  const page = ouvrir();
  // Blocked until the page lets it go on: SharedArrayBuffer of this process.
  const feu = new Int32Array(new SharedArrayBuffer(4));
  setEnvironmentData('feu', feu);
  const appareil = await page.ajouterAppareil(
    extension(`un.changer('angle', 45.5);
    const feu = process.getBuiltinModule('node:worker_threads').getEnvironmentData('feu');
    agir = () => {
      panneau.changer('l', { texte: 'bloquee' });
      setTimeout(() => { Atomics.wait(feu, 0, 0); panneau.changer('l', { texte: 'finie' }); });
    };`),
  );
  const ligne = () => trouver(appareil.controles, 'l').texte;
  try {
    page.lancer(`${CLASSE}print('pret', servo.angle())
input()
debut = ticks_ms()
lus = []
while len(lus) < 40 or ticks_diff(ticks_ms(), debut) < 2000:
    lus.append(servo.angle())
    sleep_ms(20)
print('justes', len(lus) == lus.count(45.5))
`);
    await page.attendreSortie('pret 45.5\n');
    appareil.agir('agir', null);
    await page.attendre(() => ligne() === 'bloquee', 'blocked');
    page.simulateur.repondre('');
    await page.attendreSortie('justes True\n');
    assert.equal(ligne(), 'bloquee');
    Atomics.store(feu, 0, 1);
    Atomics.notify(feu, 0);
    await page.attendre(() => ligne() === 'finie', 'the end');
    assert.equal(appareil.arret, null);
  } finally {
    Atomics.store(feu, 0, 1);
    Atomics.notify(feu, 0);
  }
});

test('a program that sweeps two servos does not stop the extension', async () => {
  const page = ouvrir();
  const recus = [];
  const appareil = await page.ajouterAppareil(extension(), (m) => recus.push(m));
  recus.length = 0;
  page.lancer(`${CLASSE}servo.angle()
print('pret')
debut = ticks_ms()
i = 0
while ticks_diff(ticks_ms(), debut) < 6000:
    servo.set_angle(i % 180)
    servo.set_angle(180 - i % 180, 1)
    i += 1
    sleep_ms(10)
servo.set_angle(12.5)
servo.set_angle(-30, 1)
print('ecrits', i > 100)
`);
  await page.attendreSortie('pret\n');
  const debut = performance.now();
  await page.attendreFin('normale');
  await page.attendre(() => bras(appareil, 1) === '12.5' && bras(appareil, 2) === '-30', 'the end');
  const secondes = (performance.now() - debut) / 1000;
  await page.attendreSortie('ecrits True\n');
  assert.equal(appareil.arret, null);
  assert.ok(recus.length > 20, `${recus.length} messages`);
  assert.ok(recus.length <= 40 * secondes, `${recus.length} messages in ${secondes} s`);
});

test('eight services that copy what a program writes without a pause: read again, and it goes on', async () => {
  const page = ouvrir();
  const appareil = await page.ajouterAppareil(`export default {
  interface: 2, nom: 'Servos', branchements: ['jacdac'],
  demarrer({ jacdac, panneau }) {
    const { services } = jacdac.brancher({
      services: Array(8).fill({ service: 'servo', valeurs: { actual_angle: 0 } }) });
    panneau.decrire(services.map((_, i) => ({ type: 'valeur', id: 'bras' + (i + 1), nom: 'Bras' })));
    services.forEach((s, i) => s.surEcriture('angle', (degres) => {
      s.changer('actual_angle', degres);
      panneau.changer('bras' + (i + 1), { valeur: degres });
    }));
  },
};`);
  page.lancer(`${CLASSE.replace('(Bras, Bras)', '(Bras,) * 8').replace(
    'self._services[1]._index = self._services[0]._index + 1',
    `for i in range(8):
            self._services[i]._index = self._services[0]._index + i`,
  )}
debut = ticks_ms()
i = 0
while ticks_diff(ticks_ms(), debut) < 6000:
    for sortie in range(8):
        servo.set_angle(i % 180, sortie)
    i += 1
    sleep_ms(10)
for sortie in range(8):
    servo.set_angle(90 + sortie, sortie)
def lus():
    return [unpack('<i', s.get(0x101))[0] // 65536 for s in servo._services]
while lus() != list(range(90, 98)):
    sleep_ms(50)
print('lus', lus())
`);
  await page.attendreSortie('lus [90, 91, 92, 93, 94, 95, 96, 97]\n');
  await page.attendreFin('normale');
  assert.equal(appareil.arret, null);
  await page.attendre(() => bras(appareil, 8) === '97', 'the panel');
});

test('a stopped extension leaves its module on the line, with its last values', async () => {
  const page = ouvrir();
  const appareil = await page.ajouterAppareil(
    extension("un.changer('angle', 20); agir = () => { throw new Error('oh'); };"),
  );
  page.lancer(`${CLASSE}servo.set_angle(33, 1)
print('pret', servo.angle(), servo.angle(1))
input()
print('puis', servo.angle(), servo.angle(1))
servo.set_angle(70)
print('ecrit', servo.angle())
`);
  await page.attendreSortie('pret 20.0 33.0\n');
  appareil.agir('agir', null);
  await page.attendre(() => appareil.arret, 'stopped');
  page.simulateur.repondre('');
  await page.attendreFin('normale');
  await page.attendreSortie('puis 20.0 33.0\necrit 70.0\n');
});

test('started again: same ids, first values', async () => {
  const page = ouvrir();
  const appareil = await page.ajouterAppareil(extension("deux.changer('angle', 20);"));
  const ids = () => page.externes.etat().map((m) => m.appareils.map(({ id }) => id));
  const avant = ids();
  page.lancer(`${CLASSE}servo.set_angle(33)
print('pret', servo.angle(), servo.angle(1))
input()
# Its first values, then the change that its code asks for at the start.
while (servo.angle(), servo.angle(1)) != (0, 20):
    sleep_ms(50)
print('puis', servo.angle(), servo.angle(1))
servo.set_angle(8)
`);
  await page.attendreSortie('pret 33.0 20.0\n');
  appareil.relancer();
  await appareil.demarree;
  assert.deepEqual(ids(), avant);
  page.simulateur.repondre('');
  await page.attendreFin('normale');
  await page.attendreSortie('puis 0.0 20.0\n');
  await page.attendre(() => bras(appareil, 1) === '8', 'heard again');
});

test('the writes reach an extension while the timers of the page are slow', async () => {
  const page = ouvrir();
  const appareil = await page.ajouterAppareil(extension());
  const { setTimeout: minuterie } = globalThis;
  try {
    globalThis.setTimeout = (fn, ms, ...reste) => minuterie(fn, Math.max(ms, 1000), ...reste);
    page.lancer(`${CLASSE}servo.angle()
print('pret')
for i in range(1, 101):
    servo.set_angle(i)
    sleep_ms(20)
input()
`);
    const vus = new Set();
    await page.attendre(() => vus.add(bras(appareil, 1)).has('100'), 'the last one');
    // Without a message that sends what is due, one value a second.
    assert.ok(vus.size > 10, `${vus.size} values`);
  } finally {
    globalThis.setTimeout = minuterie;
  }
});

test('an extension with two connections: radio and jacdac', async () => {
  const page = ouvrir();
  const appareil = await page.ajouterAppareil(
    extension("panneau.changer('l', { texte: radio.adresse }); radio.annoncerValeur('S', 1);", [
      ...['radio', 'jacdac'],
    ]),
  );
  assert.equal(appareil.arret, null);
  assert.equal(trouver(appareil.controles, 'l').texte, appareil.adresse);
  await page.attendre(
    () => page.simulateur.voisins.some((v) => v.adresse === appareil.adresse),
    'on the air',
  );
  page.lancer(`${CLASSE}servo.set_angle(60, 1)\nprint('lu', servo.angle(1))\n`);
  await page.attendreSortie('lu 60.0\n');
  await page.attendre(() => bras(appareil, 2) === '60', 'the panel');
  appareil.fermer();
  assert.deepEqual(page.externes.liste, []);
});

// Under other names than those of kit A, whose modules a program brings by naming them.
const BOUTON_ET_ANNEAU = `import jacdac_keycapbutton as jk
import jacdac_rgbring as jr
from time import sleep_ms
Bouton = getattr(jk, 'Keycap' + 'Button')
Anneau = getattr(jr, 'Rgb' + 'Ring')
bouton = Bouton()
anneau = Anneau()
`;

test('a held button and a ring of the interface 3', async () => {
  const page = ouvrir();
  const appareil = await page.ajouterAppareil(`export default {
  interface: 3, nom: 'Bouton et anneau', branchements: ['jacdac'],
  demarrer({ jacdac, panneau }) {
    const [bouton] = jacdac.brancher({ nom: 'Bouton', services: ['button'] }).services;
    const [anneau] = jacdac.brancher({ nom: 'Anneau',
      services: [{ service: 'led', valeurs: { num_pixels: 8, max_power: 200 } }] }).services;
    let debut = 0;
    panneau.decrire([
      { type: 'touche', id: 'appui', nom: 'Appuyer', action(appuye) {
        bouton.changer('pressure', appuye ? 1 : 0);
        bouton.changer('pressed', appuye);
        if (appuye) { debut = Date.now(); bouton.envoyer('down'); }
        else bouton.envoyer('up', Date.now() - debut);
      } },
      { type: 'leds', id: 'leds', nom: 'Anneau', forme: 'anneau', nombre: 8 },
    ]);
    anneau.surEcriture('pixels', (valeur) => panneau.changer('leds', { valeur }));
    anneau.surEcriture('brightness', (luminosite) => panneau.changer('leds', { luminosite }));
  },
};`);
  const leds = () => trouver(appareil.controles, 'leds');
  page.lancer(`${BOUTON_ET_ANNEAU}print('pret', bouton.get_presses(), bouton.is_pressed())
input()
appuis = 0
while not (appuis and bouton.is_pressed()):  # the register may come before the event
    appuis += bouton.get_presses()
    sleep_ms(20)
print('tenu', appuis)
input()
while bouton.is_pressed():
    sleep_ms(20)
print('lache', bouton.get_presses(), bouton.was_released())
anneau.set_brightness(100)
anneau.fill((255, 0, 0))
input()
anneau._services[0].set_pixels(bytes((0, 255, 0)))
`);
  await page.attendreSortie('pret 0 False\n');
  appareil.agir('appui', true);
  page.simulateur.repondre('');
  await page.attendreSortie('tenu 1\n');
  appareil.agir('appui', false);
  page.simulateur.repondre('');
  await page.attendreSortie('lache 0 True\n');
  await page.attendre(() => leds().valeur.length === 24, 'the ring');
  assert.deepEqual([...leds().valeur], Array(8).fill([255, 0, 0]).flat());
  assert.equal(leds().luminosite, 1);
  page.simulateur.repondre('');
  await page.attendreFin('normale');
  await page.attendre(() => leds().valeur.length === 3, 'one LED');
  assert.deepEqual(
    ledsDe(leds()).leds.map(({ couleur }) => couleur),
    ['rgb(0, 255, 0)', ...Array(7).fill('rgb(0, 0, 0)')],
  );
  assert.equal(appareil.arret, null);
});

// As that of the site: at rest until « enabled » is written, and when it is plugged.
const AU_REPOS = `export default {
  interface: 2, nom: 'Servo', branchements: ['jacdac'], utile: { classes: ['Servo'] },
  demarrer({ jacdac, panneau }) {
    const module = jacdac.brancher({ services: ['servo'] });
    const [bras] = module.services;
    panneau.decrire([
      { type: 'cadran', id: 'bras1', nom: 'Bras', min: 0, max: 180, unite: '°', repos: true }]);
    bras.surEcriture('angle', (valeur) => panneau.changer('bras1', { valeur }));
    bras.surEcriture('enabled', (oui) => panneau.changer('bras1', { repos: !oui }));
    module.surBranchement(() => panneau.changer('bras1', { repos: true }));
  },
};`;

test('a servo left at 90: at rest for the next program', async () => {
  const catalogue = [
    { id: 'servo', nom: 'Servo', utile: { classes: ['Servo'] }, branchements: ['jacdac'] },
  ];
  const classe = CLASSE.replace('(Bras, Bras)', '(Bras,)')
    .replace(/ {4}def _configure.*\n.*\n/, '')
    .replace('servo = Servo()', 'import jacdac\njacdac.Servo = Servo\nservo = jacdac.Servo()');
  for (const aLaMain of [false, true]) {
    const page = ouvrirPage({
      air: nouvelAir(),
      site: { catalogue, lireSite: async () => AU_REPOS },
    });
    if (aLaMain) await page.simulateur.extensions.ajouterDuSite('servo');
    page.lancer(`${classe}servo.set_angle(90)
servo._services[0].set(0x01, b'\\x01')
print('lu', servo.angle())
`);
    await page.attendreSortie('lu 90.0\n');
    await page.attendreFin('normale');
    const cadran = () => trouver(page.simulateur.appareils[0].appareil.controles, 'bras1');
    await page.attendre(() => cadran().valeur === 90 && !cadran().repos, 'the dial');
    page.lancer(`${classe}print('lu', servo.angle())\n`);
    await page.attendreFin('normale');
    await page.attendreSortie(aLaMain ? 'lu 90.0\n' : 'lu 0.0\n');
    assert.deepEqual([cadran().valeur, cadran().repos], [90, !aLaMain], `by hand: ${aLaMain}`);
    assert.equal(page.simulateur.appareils.length, 1);
  }
});
