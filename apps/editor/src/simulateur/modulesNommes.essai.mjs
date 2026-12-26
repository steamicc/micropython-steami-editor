// The Jacdac modules of the site that a program names, plugged when it starts, with all that is real
// but the browser (page.banc.mjs): « Essayer » at once, on a page that has loaded nothing yet.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setEnvironmentData } from 'node:worker_threads';
import { nouvelAir } from './banc.mjs';
import { trouver } from './extensions/panneau.mjs';
import { ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);

// The class of a servo, that the pinned library does not have yet, given to jacdac.
const CLASSE = `from struct import pack
import jacdac
class Bras(jacdac.Service):
    CLASS = 0x12FC9103
class Servo(jacdac.Module):
    _SERVICES = (Bras,)
    _NAME = 'Servo'
    def set_angle(self, angle):
        if self._bind():
            self._services[0].set(0x02, pack('<i', int(angle * 65536)))
jacdac.Servo = Servo
`;
const PROGRAMME = `${CLASSE}jacdac.Servo().set_angle(90)
print('fini')
`;
const J01 = 'Servo: not on the Jacdac bus (J01)';

const CATALOGUE = [
  { id: 'servo', nom: 'Servo', utile: { classes: ['Servo'] }, branchements: ['jacdac'] },
];
// avant: what it does before its module is there.
const servo = (avant = '') => `export default {
  interface: 2, nom: 'Servo', branchements: ['jacdac'], utile: { classes: ['Servo'] },
  async demarrer({ jacdac, panneau }) {
    ${avant}
    const [bras] = jacdac.brancher({ services: ['servo'] }).services;
    panneau.decrire([{ type: 'cadran', id: 'bras', nom: 'Bras', min: 0, max: 180, unite: '°' }]);
    bras.surEcriture('angle', (degres) => panneau.changer('bras', { valeur: degres }));
  },
};`;
const ouvrir = (lireSite) =>
  ouvrirPage({ air: nouvelAir(), site: { catalogue: CATALOGUE, lireSite } });
const ids = (page) => page.simulateur.appareils.map((a) => a.id);
const angle = (page) => {
  const appareil = page.simulateur.appareils[0]?.appareil;
  return appareil && trouver(appareil.controles, 'bras')?.valeur;
};

// Without a word of the library.
async function finir(page) {
  await page.attendreFin('normale');
  await page.attendreSortie('fini\n');
  assert.equal(page.sortie, 'fini\n');
}

test('launched as soon as the page is open: the only write of the program moves the servo', async () => {
  const page = ouvrir(async () => servo());
  page.lancer(PROGRAMME);
  await finir(page);
  await page.attendre(() => angle(page) === 90, 'the dial');

  // Again, with the module that is there; then without it.
  page.lancer(PROGRAMME);
  await finir(page);
  assert.deepEqual(ids(page), ['servo']);
  page.lancer("import jacdac\nprint('rien')\n");
  await page.attendreFin('normale');
  assert.deepEqual([ids(page), page.externes.liste], [[], []]);
});

test('a cursor at 60: the first read of each new program, staying there or back again', async () => {
  // It says its cursor when it is plugged, as docs/interface.md of the extensions asks.
  const page = ouvrir(
    async () => `export default {
  interface: 2, nom: 'Servo', branchements: ['jacdac'], utile: { classes: ['Servo'] },
  demarrer({ jacdac, panneau }) {
    const module = jacdac.brancher({ services: ['servo'] });
    const dire = () => module.services[0].changer('angle', panneau.lire('bras'));
    panneau.decrire([{ type: 'curseur', id: 'bras', nom: 'Bras', min: 0, max: 180, action: dire }]);
    module.surBranchement((oui) => oui && dire());
  },
};`,
  );
  const lire = `${CLASSE}servo = jacdac.Servo()
servo._bind()
print('lu', int.from_bytes(servo._services[0].get(0x02), 'little') >> 16)
`;
  const lancer = async (programme, sortie) => {
    page.lancer(programme);
    await page.attendreFin('normale');
    await page.attendreSortie(sortie);
  };
  await lancer(lire, 'lu 0\n');
  page.simulateur.appareils[0].appareil.agir('bras', 60);
  await lancer(`${lire}servo.set_angle(12)\n`, 'lu 60\n');
  await lancer(lire, 'lu 60\n');
  await lancer("import jacdac\nprint('rien')\n", 'rien\n');
  assert.deepEqual(ids(page), []);
  await lancer(lire, 'lu 60\n');
  assert.equal(angle(page), 60);
});

test('an extension that takes too long: the program starts, and its module comes later', async () => {
  const page = ouvrir(async () => servo('await new Promise((r) => setTimeout(r, 6000));'));
  page.simulateur.preparer();
  await page.attendre(() => page.simulateur.etat === 'pret', 'the engine');
  const debut = performance.now();
  page.lancer(`${PROGRAMME}from time import sleep_ms
s = jacdac.Servo()
while not s.is_connected():
    sleep_ms(50)
s.set_angle(45)
`);
  await page.attendre(() => page.simulateur.etat === 'execution', 'the start');
  const attente = performance.now() - debut;
  assert.ok(attente > 2900 && attente < 5000, `${attente} ms`);
  await page.attendreSortie('fini\n');
  assert.ok(page.sortie.includes(J01), page.sortie);
  assert.equal(angle(page), undefined);
  await page.attendreFin('normale');
  await page.attendre(() => angle(page) === 45, 'the dial');
});

test('an extension that cannot be loaded: the program starts, and the library says J01', async () => {
  const page = ouvrir(() => Promise.reject(new Error('offline')));
  page.lancer(PROGRAMME);
  await page.attendreFin('normale');
  await page.attendreSortie(J01);
  assert.deepEqual(page.simulateur.extensions.absents, ['Servo']);
  assert.deepEqual(ids(page), []);
});

test('the number of the panel is that of the program', async () => {
  // Each one has the angle of its cursor, once feux lets it plug its module.
  const code = `export default {
  interface: 2, nom: 'Servo', branchements: ['jacdac'],
  utile: { classes: ['Servo'], parObjet: true },
  async demarrer({ jacdac, panneau }) {
    const feux = process.getBuiltinModule('node:worker_threads').getEnvironmentData('feux');
    const n = Atomics.add(feux, 0, 1);
    while (Atomics.load(feux, 1 + n) === 0) await new Promise((r) => setTimeout(r, 5));
    const module = jacdac.brancher({ services: ['servo'] });
    const dire = () => module.services[0].changer('angle', panneau.lire('bras'));
    panneau.decrire([{ type: 'curseur', id: 'bras', nom: 'Bras', min: 0, max: 180, action: dire }]);
    module.surBranchement((oui) => oui && dire());
  },
};`;
  const programme = `${CLASSE}servos = [jacdac.Servo(0), jacdac.Servo(1)]
for servo in servos:
    servo._bind()
    print('lu', int.from_bytes(servo._services[0].get(0x02), 'little') >> 16)
`;
  const catalogue = [{ ...CATALOGUE[0], utile: { classes: ['Servo'], parObjet: true } }];
  for (const ordre of [
    [0, 1],
    [1, 0],
  ]) {
    const feux = new Int32Array(new SharedArrayBuffer(12));
    setEnvironmentData('feux', feux);
    const page = ouvrirPage({ air: nouvelAir(), site: { catalogue, lireSite: async () => code } });
    const { simulateur } = page;
    page.lancer(programme);
    await page.attendre(() => simulateur.appareils.length === 2, 'the two devices');
    await page.attendre(() => feux[0] === 2, 'their rooms');
    for (const n of ordre) {
      const avant = page.externes.liste.length;
      feux[1 + n] = 1;
      await page.attendre(() => page.externes.liste.length === avant + 1, 'its module');
    }
    await page.attendreFin('normale');
    await page.attendreSortie('lu 0\nlu 0\n');
    const angles = new Map([
      [1, 60],
      [2, 120],
    ]);
    for (const { numero, appareil } of simulateur.appareils) {
      appareil.agir('bras', angles.get(numero));
    }
    page.lancer(programme);
    await page.attendreSortie('lu 60\nlu 120\n');
    await page.attendreFin('normale');
    await page.quitter();
  }
});
