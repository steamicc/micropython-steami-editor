// The Jacdac modules of the page with the real engine, in its worker, and the real library: the
// class of the module is in the program, as an author writes it (page.banc.mjs).
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { executer } from '../../scripts/essai-simulateur.mjs';
import { arreterTout, lancer, lancerDansWorker, nouvelAir } from './banc.mjs';
import { fermerPieces, poserAppareil } from './extensions/piece.banc.mjs';
import { creerMemoire } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);
afterEach(arreterTout);
afterEach(fermerPieces);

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

// --- The bench: a program without the page (banc.mjs), and the scenarios (scripts/) -----------

// An extension that a program needs when it names Servo in jacdac: its servo starts at 90 degrees.
const essai = (corps) => `export default {
  interface: 3, nom: 'Servo', branchements: ['jacdac'], utile: { classes: ['Servo'] },
  async demarrer({ jacdac, panneau }) {
    ${corps}
  },
};`;
const SERVO = essai(`const [bras] = jacdac.brancher({
      services: [{ service: 'servo', valeurs: { angle: 90 } }],
    }).services;
    panneau.decrire([{ type: 'valeur', id: 'bras', nom: 'Bras', valeur: 90 }]);
    bras.surEcriture('angle', (degres) => panneau.changer('bras', { valeur: degres }));`);
const CATALOGUE = [
  { id: 'servo', nom: 'Servo', utile: { classes: ['Servo'] }, branchements: ['jacdac'] },
];
// Unlike that of the library, its angle is read too.
const SERVO_DE_JACDAC = `from struct import pack, unpack
from time import sleep_ms
import jacdac
class Bras(jacdac.Service):
    CLASS = 0x12FC9103
class Servo(jacdac.Module):
    _SERVICES = (Bras,)
    _NAME = 'Servo'
    def angle(self):
        lu = self._services[0].get(${ANGLE}) if self._bind() else None
        return unpack('<i', lu)[0] // 65536 if lu else None
    def set_angle(self, angle):
        if self._bind():
            self._services[0].set(${ANGLE}, pack('<i', angle * 65536))
jacdac.Servo = Servo
servo = jacdac.Servo()
`;
// The boards and the extensions that a scenario left there: how many.
const restes = async () => (await arreterTout()).length + (await fermerPieces()).length;
const enFichiers = (contenu) => [{ nom: 'main.py', contenu }];

// A scenario on this program, as the trial of the examples plays it. codes: the extensions of the
// site, by their id; programmes: those of the other boards. A busy machine has the time to follow.
const jouerEssai = (
  programme,
  { cartes = {}, retards = {}, etapes },
  { codes = {}, catalogue = [], programmes = {} } = {},
) =>
  executer(
    enFichiers(programme),
    { cartes, retards, etapes: etapes.map((etape) => ({ delai: 25_000, ...etape })) },
    {
      lire: async (id) => ({ fichiers: enFichiers(programmes[id]) }),
      site: { catalogue, lireSite: async (id) => codes[id] },
    },
  );

test('the bench: a program and a line of the console find the modules of the page', async () => {
  const page = creerMemoire();
  const externes = creerModulesExternes({ memoire: page });
  const ecritures = [];
  const cle = externes.poser(
    { nom: 'Servo', services: [{ classe: 0x12fc9103, registres: [[ANGLE, [90], true]] }] },
    { surEcriture: (service, numero, octets) => ecritures.push(octets[0]) },
  );
  const ici = await lancer(`${CLASSE}print('lu', servo.angle())\nservo.set_angle(33)\n`, {
    ...{ page, externes },
  });
  assert.equal(ici.texte, 'lu 90\n');
  assert.deepEqual(ecritures, [33]);

  const banc = await lancerDansWorker(`${CLASSE}print('lu', servo.angle())\n`);
  await banc.attendreFin();
  assert.match(banc.texte, /J01\)\nlu None\n$/, 'its own modules by default: none');
  assert.deepEqual(banc.externes.liste, []);
  await banc.arreter();

  // While it runs, then once it has ended.
  externes.changer(cle, 0, ANGLE, [44]);
  const suite = await lancerDansWorker(
    `${CLASSE}print('lu', servo.angle())
while servo.angle() != 50:
    sleep_ms(20)
servo.set_angle(60)
`,
    { page, externes },
  );
  assert.equal(suite.externes, externes);
  await suite.attendreTexte('lu 44\n');
  externes.changer(cle, 0, ANGLE, [50]);
  await suite.attendreFin();
  assert.equal(ecritures.at(-1), 60);
  externes.changer(cle, 0, ANGLE, [70]);
  suite.commander("'puis', servo.angle()");
  await suite.attendreTexte("('puis', 70)\n");
  await suite.arreter();
});

test('the bench: the last value written before an endless computation is told', async () => {
  const page = creerMemoire();
  const externes = creerModulesExternes({ memoire: page });
  const ecritures = [];
  externes.poser(
    { nom: 'Servo', services: [{ classe: 0x12fc9103, registres: [[ANGLE, [90], true]] }] },
    { surEcriture: (service, numero, octets) => ecritures.push(octets[0]) },
  );
  const banc = await lancerDansWorker(
    `${CLASSE}for angle in range(40):
    servo.set_angle(angle)
print('calcul')
while True:
    pass
`,
    { page, externes },
  );
  await banc.attendreTexte('calcul\n');
  await new Promise((resoudre) => setTimeout(resoudre, 300));
  const dites = [...ecritures]; // before the stop
  await banc.arreter();
  assert.equal(dites.at(-1), 39);
});

test('the bench: a program that ends or is stopped leaves the modules to the next one', async () => {
  const page = creerMemoire();
  const externes = creerModulesExternes({ memoire: page });
  const cle = externes.poser({
    nom: 'Servo',
    services: [{ classe: 0x12fc9103, registres: [[ANGLE, [90], true]] }],
  });
  // At once when nothing runs, else once the engine has read it.
  const changer = (angle) => {
    externes.changer(cle, 0, ANGLE, [angle]);
    return externes.etat()[0].services[0].registres[0][1][0];
  };
  const fini = await lancerDansWorker("print('fini')\n", { page, externes });
  await fini.attendreFin();
  assert.equal(changer(10), 10);

  const suite = await lancerDansWorker(
    `${CLASSE}print('lu', servo.angle())
while servo.angle() != 20:
    sleep_ms(20)
print('vu')
input()
`,
    { page, externes },
  );
  await suite.attendreTexte('lu 10\n');
  await fini.arreter();
  assert.equal(changer(20), 10, 'the former one does not stop the modules of this one');
  await suite.attendreTexte('vu\n');
  await suite.arreter();
  assert.equal(changer(30), 30);
});

test('the bench: in the thread of the test too, an extension answers what the program writes', async () => {
  const page = creerMemoire();
  const externes = creerModulesExternes({ memoire: page });
  const angle = () => externes.etat()[0].services[0].registres[0][1][0];
  const cle = externes.poser(
    { nom: 'Servo', services: [{ classe: 0x12fc9103, registres: [[ANGLE, [90], true]] }] },
    { surEcriture: (service, numero, [ecrit]) => externes.changer(cle, 0, ANGLE, [ecrit + 1]) },
  );
  const { texte } = await lancer(
    `${CLASSE}servo.set_angle(33)
for _ in range(100):
    if servo.angle() == 34:
        break
    sleep_ms(20)
print('lu', servo.angle())
`,
    { page, externes },
  );
  assert.equal(texte, 'lu 34\n');
  externes.changer(cle, 0, ANGLE, [50]);
  assert.equal(angle(), 50, 'at once: nothing runs any more');
});

test('the bench: a Jacdac extension added by a scenario, its panel set and read', async () => {
  const anneau = essai(`
    const [bras] = jacdac.brancher({ services: ['servo'] }).services;
    panneau.decrire([
      { type: 'touche', id: 'appui', nom: 'Appuyer',
        action: (appuye) => bras.changer('angle', appuye ? 45 : 0) },
      { type: 'leds', id: 'leds', nom: 'Anneau', forme: 'anneau', nombre: 8, luminosite: 0 },
    ]);
    bras.surEcriture('angle', (degres) => panneau.changer('leds', { luminosite: degres / 100 }));`);
  const etapes = [
    { texte: 'pret' },
    { ajouter: 'anneau', appareil: 'mien' },
    { regler: { appui: true }, appareil: 'mien' },
    { texte: 'appuye' },
    { regler: { appui: false }, appareil: 'mien' },
    { montre: { leds: 'Anneau : 8 LED, luminosité 50 %' }, appareil: 'mien' },
    { fin: true },
  ];
  const programme = `${SERVO_DE_JACDAC}print('pret')
while servo.angle() != 45:
    sleep_ms(20)
print('appuye')
while servo.angle() != 0:
    sleep_ms(20)
servo.set_angle(50)
`;
  const { panne, scenario, raison } = await jouerEssai(
    ...[programme, { etapes }, { codes: { anneau } }],
  );
  assert.deepEqual([panne, scenario, raison], [undefined, null, 'normale']);
});

test('the bench: a module that the program names is there before its first line', async () => {
  const lent = SERVO.replace('const [bras]', 'await new Promise((r) => setTimeout(r, 300));\n$&');
  const { texte, panne, scenario } = await jouerEssai(
    `${SERVO_DE_JACDAC}print('lu', servo.angle())\n`,
    { etapes: [{ fin: true }] },
    // One for a class: this other one, that has no code, is not asked for.
    { codes: { servo: lent }, catalogue: [...CATALOGUE, { ...CATALOGUE[0], id: 'autre' }] },
  );
  assert.deepEqual([texte, panne, scenario], ['lu 90\n', undefined, null]);
  assert.equal(await restes(), 0);

  const rien = await jouerEssai(
    "import jacdac\nprint('modules', len(jacdac.devices()))\n",
    { etapes: [{ fin: true }] },
    { codes: { servo: SERVO }, catalogue: CATALOGUE },
  );
  assert.match(rien.texte, /^modules 6$/m, 'only when it is named: those of kit A');
});

test('the bench: a scenario names the extension that the program brought, to read it', async () => {
  const servo = essai(`
    const [bras] = jacdac.brancher({ services: ['servo'] }).services;
    panneau.decrire([{ type: 'cadran', id: 'bras', nom: 'Bras', min: 0, max: 180 }]);
    bras.surEcriture('angle', (valeur) => panneau.changer('bras', { valeur }));`);
  const { panne, scenario, texte } = await jouerEssai(
    `${SERVO_DE_JACDAC}servo.set_angle(120)\nprint('servos', len(jacdac.devices()))\n`,
    {
      etapes: [
        { ajouter: 'servo', appareil: 'mien' },
        { montre: { bras: 120 }, appareil: 'mien' },
        { fin: true },
      ],
    },
    { codes: { servo }, catalogue: CATALOGUE },
  );
  assert.deepEqual([panne, scenario], [undefined, null]);
  assert.match(texte, /^servos 1$/m, 'not a second one');
});

test('the bench: an extension stopped at its start is an error, with its reason', async () => {
  const casse = essai("throw new Error('pas de servo');");
  const programme = `${SERVO_DE_JACDAC}print('lance')\n`;
  const { texte, panne } = await jouerEssai(
    programme,
    // Of the other board: this one is not waited for.
    { cartes: { autre: 'x' }, etapes: [{ attendre: 100 }, { fin: true, carte: 'autre' }] },
    { codes: { servo: casse }, catalogue: CATALOGUE, programmes: { x: programme } },
  );
  assert.equal(texte, '');
  assert.equal(panne, 'extension servo: Error: pas de servo');

  // Nor does the other board, that was to start later, stay there.
  const seule = await jouerEssai(
    programme,
    { cartes: { autre: 'x' }, retards: { autre: 500 }, etapes: [{ fin: true }] },
    { codes: { servo: casse }, catalogue: CATALOGUE, programmes: { x: 'input()\n' } },
  );
  assert.equal(seule.panne, 'extension servo: Error: pas de servo');
  await pause(1500);
  assert.equal(await restes(), 0);

  const options = { air: nouvelAir(), adresseCarte: 'c0:00:00:00:00:01', fichiers: [] };
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  await assert.rejects(
    poserAppareil('servo', {
      ...{ ...options, externes, demarrageMs: 500 },
      code: essai("jacdac.brancher({ services: ['servo'] });\n    await new Promise(() => {});"),
    }),
    /^Error: extension servo: its start is not over after 500 ms$/,
  );
  assert.deepEqual(externes.liste, [], 'closed, its module with it');
});

test('the bench: an extension that shows no panel is there once its start is over', async () => {
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  const { appareil, fermer } = await poserAppareil('servo', {
    ...{ air: nouvelAir(), adresseCarte: 'c0:00:00:00:00:01', fichiers: [], externes },
    code: essai("jacdac.brancher({ services: ['servo'] });"),
  });
  assert.deepEqual(appareil.controles, []);
  assert.equal(externes.liste.length, 1);
  fermer();
  assert.deepEqual(externes.liste, []);
});

test('two boards of a scenario do not share their modules', async () => {
  const compter = "print('modules', len(jacdac.devices()))\n";
  // Nor their programs: it follows that of its own board.
  const servo = SERVO.replace(
    /bras\.surEcriture/,
    "programme.suivreAppel('abs', (n) => n && bras.changer('angle', Number(n)));\n$&",
  ).replace('panneau }', 'panneau, programme }');
  const { texte, panne, scenario } = await jouerEssai(
    `${SERVO_DE_JACDAC}servo.set_angle(abs(33))\nprint('ecrit')\ninput()\n`,
    {
      cartes: { autre: 'x' },
      retards: { autre: 1500 },
      etapes: [
        { texte: 'ecrit' },
        { texte: 'modules 1\n', carte: 'autre' },
        { texte: 'lu 90\n', carte: 'autre' },
      ],
    },
    {
      ...{ codes: { servo }, catalogue: CATALOGUE },
      programmes: { x: `${SERVO_DE_JACDAC}${compter}print('lu', servo.angle())\n` },
    },
  );
  assert.deepEqual([panne, scenario], [undefined, null], texte);
});
