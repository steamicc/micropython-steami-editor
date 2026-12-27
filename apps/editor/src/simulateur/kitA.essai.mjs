// The modules of kit A that the page describes (kitA/), with all that is real but the browser: the
// room of an extension, then the engine in its worker and the library (page.banc.mjs).
//
// The first tests are also what refuses a description that never ends: in the page it would hold
// the tab, and no timeout of a test stops it. Each one is played in a worker first, and nothing here
// plays it in this thread before that.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { afterEach } from 'node:test';
import { decrire } from '../bus/phrases.mjs';
import { nouvelAir } from './banc.mjs';
import { creerAppareil } from './extensions/appareil.mjs';
import { PAR_SECONDE } from './extensions/controle.mjs';
import { creerBranchementJacdac, ouvrirPiece } from './extensions/piece.banc.mjs';
import { creerMemoire } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);

const PIECE_MS = 5000;
// Two messages of an extension, its change and its answer to a ping, at the pace that the page takes.
const GESTE_MS = 2000 / PAR_SECONDE;

// What a program writes in the first service of a module, as the engine tells it.
function programme(externes, [code, octets]) {
  const [{ cle }] = externes.liste;
  const dit = { cle, service: 0, genre: 'registre', code, duProgramme: true };
  externes.recevoir({ ...dit, octets: Uint8Array.from(octets) });
}

// By kind: its file, and what the pupil does with its panel, [id, value], or the program with its
// registers, [programme, [number, bytes]].
const de0a100 = (id) => Array.from({ length: 101 }, (_, v) => [id, v]);
const PRESSION = [
  ['appuyer', true],
  ['appuyer', false],
];
const JEUX = {
  KeycapButton: { fichier: 'bouton.mjs', gestes: PRESSION },
  RotaryButton: {
    fichier: 'rotatif.mjs',
    gestes: [
      ...['gauche', 'gauche', 'droite', 'droite', 'droite'].map((sens) => [sens, null]),
      ...PRESSION,
    ],
  },
  Slider: { fichier: 'slider.mjs', gestes: de0a100('position') },
  LightSensor: { fichier: 'lumiere.mjs', gestes: de0a100('lumiere') },
  MagnetSensor: { fichier: 'aimant.mjs', gestes: de0a100('force') },
  RgbRing: {
    fichier: 'anneau.mjs',
    gestes: [
      [2, Array.from({ length: 24 }, (_, i) => 10 * i)],
      [1, [255]],
      [2, [0, 255, 0]],
      [1, []],
      [7, [60, 0]],
    ].map((ecrit) => [programme, ecrit]),
  },
};

const nouveauxExternes = () => creerModulesExternes({ memoire: creerMemoire() });

// What the module holds: 'service number' -> its bytes.
const registresDe = (externes) =>
  Object.fromEntries(
    externes
      .etat()
      .flatMap(({ services }) =>
        services.flatMap(({ registres }, service) =>
          registres.map(([n, octets]) => [`${service} ${n}`, Buffer.from(octets).toString('hex')]),
        ),
      ),
  );

// What its LEDs show.
const ledsDe = ({ controles }) =>
  controles
    .filter(({ type }) => type === 'leds')
    .map(({ valeur, luminosite }) => [[...valeur], luminosite]);

// The registers once it is there, after each gesture, and started afresh after the last one.
// joue: an appareil, or jouer(). fini(): all that was asked for has been done.
async function relever(joue, externes, gestes, fini = async () => {}) {
  const releves = [];
  const noter = async (quoi) => {
    await fini();
    assert.equal(joue.arret, null, joue.arret?.detail);
    releves.push([quoi, registresDe(externes), ledsDe(joue)]);
  };
  await noter('start');
  for (const [id, valeur] of gestes) {
    if (id === programme) programme(externes, valeur);
    else assert.equal(joue.agir(id, valeur), null);
    await noter(`${id.name ?? id} ${valeur}`);
  }
  externes.liste.forEach(({ cle }) => externes.repartir(cle));
  await noter('a new program');
  return releves;
}

// In the room of an extension. Rejects when its code does not come back.
async function releverEnPiece(code, gestes) {
  const externes = nouveauxExternes();
  let port;
  const appareil = creerAppareil({
    branchements: { jacdac: creerBranchementJacdac({ externes, groupeMs: 0 }) },
    code,
    ouvrirPiece(depart) {
      const piece = ouvrirPiece(depart);
      ({ port } = piece);
      return piece;
    },
  });
  async function aTemps(promesse) {
    let minuterie;
    const limite = new Promise((_, refuser) => {
      minuterie = setTimeout(() => refuser(new Error('it does not come back')), PIECE_MS);
    });
    try {
      return await Promise.race([promesse, limite]);
    } finally {
      clearTimeout(minuterie);
    }
  }
  // Its answer to a ping comes after the changes of what came before.
  const vivant = () =>
    new Promise((resoudre) => {
      port.addEventListener('message', function ecouter({ data }) {
        if (data.type !== 'vivant') return;
        port.removeEventListener('message', ecouter);
        resoudre();
      });
      port.postMessage({ type: 'ping' });
    });
  try {
    await aTemps(appareil.demarree);
    return await relever(appareil, externes, gestes, async () => {
      await aTemps(vivant());
      await new Promise((r) => setTimeout(r, GESTE_MS));
    });
  } finally {
    appareil.fermer();
  }
}

const enPiece = new Map(); // kind -> what it gave there
for (const [genre, { fichier, gestes }] of Object.entries(JEUX)) {
  test(`${genre}: it runs in the room of an extension, and comes back`, async () => {
    const code = await readFile(new URL(`./kitA/${fichier}`, import.meta.url), 'utf8');
    enPiece.set(genre, await releverEnPiece(code, gestes));
  });
}

test('a description that never ends is refused: at its start, or in a function', async () => {
  const sansFin = (demarrer) =>
    `export default { interface: 2, nom: 'X', branchements: ['jacdac'], demarrer({ panneau }) { ${demarrer} } };`;
  const bouton = [['b', null]];
  await Promise.all(
    [
      'for (;;);',
      "panneau.decrire([{ type: 'bouton', id: 'b', nom: 'b', action() { for (;;); } }]);",
    ].map((corps) => assert.rejects(releverEnPiece(sansFin(corps), bouton), /does not come back/)),
  );
});

// Only what has come back from its room is played here.
async function chargerKitA() {
  assert.equal(enPiece.size, Object.keys(JEUX).length, 'a description did not run in its room');
  return { ...(await import('./kitA/modulesKitA.mjs')), ...(await import('./kitA/jouer.mjs')) };
}

test('each description runs in the room of an extension too, with the same bytes', async () => {
  const { DESCRIPTIONS, jouer } = await chargerKitA();
  assert.deepEqual(Object.keys(JEUX), Object.keys(DESCRIPTIONS), 'a description without its trial');
  for (const [genre, { gestes }] of Object.entries(JEUX)) {
    const externes = nouveauxExternes();
    const joue = jouer(DESCRIPTIONS[genre], { externes, emplacement: `${genre}1` });
    const ici = await relever(joue, externes, gestes);
    // There, the module also has the registers of its service that kit A does not answer for.
    const memes = enPiece
      .get(genre)
      .map(([quoi, lus, leds], i) => [
        quoi,
        Object.fromEntries(Object.keys(ici[i][1]).map((nom) => [nom, lus[nom]])),
        leds,
      ]);
    assert.deepEqual(memes, ici);
    const distincts = new Set(ici.map(([, ...lus]) => JSON.stringify(lus)));
    assert.ok(distincts.size > 1, `${genre}: its gestures change nothing`);
  }
});

// The page of the editor: a program that names a module of kit A brings it.
async function ouvrir() {
  await chargerKitA();
  return ouvrirPage({ air: nouvelAir() });
}
const ENTETE = `from jacdac import Slider, devices
from time import sleep_ms, ticks_diff, ticks_ms
`;

const EXTENSION = `export default {
  interface: 2, nom: 'Potard', branchements: ['jacdac'],
  demarrer({ jacdac }) {
    jacdac.brancher({ services: [{ service: 'potentiometer', valeurs: { position: 0.8 } }] });
  },
};`;

test('an extension added first does not change the order of devices()', async () => {
  const page = await ouvrir();
  await page.ajouterAppareil(EXTENSION);
  page.lancer(`${ENTETE}devices()\nSlider(0), Slider(1)\nprint('fini')\n`);
  await page.attendreFin('normale');
  await page.attendreSortie('fini\n');
  const lus = page.sortie.match(/^[0-9a-f]{16}/gm);
  const attendus = page.externes
    .etat()
    .map(({ cle, appareils: [{ id }] }) => [cle, Buffer.from(id).toString('hex')]);
  assert.deepEqual(
    attendus.map(([cle]) => cle),
    ['ext:1', 'Slider1', 'Slider2'],
  );
  assert.deepEqual(lus, [attendus[1][1], attendus[2][1], attendus[0][1]]);
});

test('Slider(0) is « Slider 1 », with an extension already there', async () => {
  const page = await ouvrir();
  await page.ajouterAppareil(EXTENSION);
  const { simulateur } = page;
  page.lancer(`${ENTETE}Slider(0), Slider(1)\n`);
  await page.attendreFin('normale');
  simulateur.regler('Slider1', 20);
  simulateur.regler('Slider2', 60);
  page.lancer(`${ENTETE}Slider(0), Slider(1)
curseurs = [Slider(i) for i in range(3)]
print('lus', [round(c.position()) for c in curseurs])
while round(curseurs[0].position()) != 40:
    sleep_ms(20)
print('puis', [round(c.position()) for c in curseurs])
`);
  await page.attendreSortie('lus [20, 60, 80]\n');
  assert.deepEqual(
    simulateur.jacdac.modules.map(({ nom }) => nom),
    ['Slider 1', 'Slider 2'],
  );
  simulateur.regler('Slider1', 40);
  await page.attendreFin('normale');
  await page.attendreSortie('puis [40, 60, 80]\n');
});

test('unplugged, then plugged again while a program reads: never 0, the cursor is at 60', async () => {
  const page = await ouvrir();
  page.lancer(`${ENTETE}Slider()\n`);
  await page.attendreFin('normale');
  page.simulateur.regler('Slider1', 60);
  page.lancer(`${ENTETE}c = Slider()
print('pret', round(c.position()))
vus = set()
fois = 0
debut = ticks_ms()
while ticks_diff(ticks_ms(), debut) < 8000:
    lu = c._services[0].get(0x101)
    if lu is not None:
        vus.add(bytes(lu))
        fois += 1
print('vus', fois > 50, sorted(vus))
`);
  await page.attendreSortie('pret 60\n');
  for (let i = 0; i < 40; i++) {
    page.simulateur.brancherJacdac('Slider1', false);
    await new Promise((r) => setTimeout(r, 40));
    page.simulateur.brancherJacdac('Slider1', true);
    await new Promise((r) => setTimeout(r, 120));
  }
  await page.attendreFin('normale');
  await page.attendreSortie("vus True [b'\\x00\\x99']\n");
});

test('the exchanges of the line: as with the Slider that the engine had', async () => {
  const page = await ouvrir();
  const { simulateur } = page;
  const PROGRAMME = `${ENTETE}c = Slider()
print('lu', round(c.position()))
sleep_ms(400)
c.position()
print('fini')
`;
  page.lancer(PROGRAMME);
  await page.attendreSortie('fini\n');
  await page.attendreFin('normale');
  simulateur.regler('Slider1', 60);
  page.lancer(PROGRAMME);
  await page.attendreSortie('lu 60\n');
  // The program still asks it.
  simulateur.brancherJacdac('Slider1', false);
  await page.attendreFin('normale');
  await page.attendreSortie('fini\n');
  const demande = 'La carte demande sa position au potentiomètre (module 5c51). Le module';
  const sans = ['personne', 'sans réponse', `${demande} ne répond pas.`];
  assert.deepEqual(
    simulateur.echangesJacdac.liste.map((e) => {
      const { etat, resume, phrase } = decrire(e);
      return [etat, resume, phrase];
    }),
    [['normal', '59,8 %', `${demande} répond 59,8 %.`], sans, sans, sans],
  );
});

test('a magnet already there when a program starts: read at once, active again once plugged', async () => {
  const page = await ouvrir();
  const { simulateur } = page;
  page.lancer('from jacdac import MagnetSensor\nMagnetSensor()\n');
  await page.attendreFin('normale');
  simulateur.regler('MagnetSensor1', 50);
  page.lancer(`from jacdac import MagnetSensor
from time import sleep_ms
a = MagnetSensor()
print('lu', round(a.strength()), a.is_detected(), a.was_detected())
while not a.was_detected():
    sleep_ms(20)
print('puis', round(a.strength()), a.is_detected())
while a.is_detected():
    sleep_ms(20)
sleep_ms(100)  # the library keeps a reading 50 ms
print('enfin', round(a.strength()), a.was_detected())
`);
  await page.attendreSortie('lu 50 True False\n');
  simulateur.brancherJacdac('MagnetSensor1', false);
  await new Promise((r) => setTimeout(r, 200));
  simulateur.brancherJacdac('MagnetSensor1', true);
  await page.attendreSortie('puis 50 True\n');
  simulateur.regler('MagnetSensor1', 18);
  await page.attendreFin('normale');
  await page.attendreSortie('enfin 18 False\n');
});

const ENTETE_BOUTONS = `from jacdac import KeycapButton, RotaryButton
from time import sleep_ms, ticks_diff, ticks_ms
`;

test('three short presses while a program computes: all counted', async () => {
  const page = await ouvrir();
  const { simulateur } = page;
  page.lancer(`${ENTETE_BOUTONS}b = KeycapButton()
print('pret', b.get_presses())
debut = ticks_ms()
while ticks_diff(ticks_ms(), debut) < 1500:
    pass
print('calcul fini')
sleep_ms(200)
print('appuis', b.get_presses(), b.is_pressed(), b.get_presses())
`);
  await page.attendreSortie('pret 0\n');
  for (let i = 0; i < 3; i++) {
    simulateur.appuyerJacdac('KeycapButton1');
    await new Promise((r) => setTimeout(r, 30));
    simulateur.relacherJacdac('KeycapButton1');
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.doesNotMatch(page.sortie, /calcul fini/, 'pressed too late');
  await page.attendreFin('normale');
  await page.attendreSortie('appuis 3 False 0\n');
});

test('two buttons held together: each its own', async () => {
  const page = await ouvrir();
  const { simulateur } = page;
  page.lancer(`${ENTETE_BOUTONS}a, b = KeycapButton(), RotaryButton()
vus = []
print('pret', a.is_pressed(), b.is_pressed())
while len(vus) < 5:
    lu = (a.is_pressed(), b.is_pressed())
    if not vus or lu != vus[-1]:
        vus.append(lu)
        print('vu', *lu)
    sleep_ms(10)
print('appuis', a.get_presses(), b.get_presses())
`);
  await page.attendreSortie('vu False False\n');
  simulateur.appuyerJacdac('KeycapButton1');
  await page.attendreSortie('vu True False\n');
  simulateur.appuyerJacdac('RotaryButton1');
  await page.attendreSortie('vu True True\n');
  simulateur.relacherJacdac('KeycapButton1');
  await page.attendreSortie('vu False True\n');
  simulateur.relacherJacdac('RotaryButton1');
  await page.attendreFin('normale');
  await page.attendreSortie('appuis 1 1\n');
});

const ANNEAU = `from jacdac import RgbRing
from time import sleep_ms, ticks_diff, ticks_ms
anneau = RgbRing()
`;
const ETEINT = Array(8).fill([0, 0, 0]);
// The colour of each LED that the page shows, and the brightness in %.
function montre({ simulateur }) {
  const [{ panneau }] = simulateur.jacdac.modules;
  const [{ nombre, valeur, luminosite }] = panneau.controles;
  const couleurs = Array.from({ length: nombre }, (_, i) =>
    [0, 1, 2].map((canal) => valeur[3 * i + canal] ?? 0),
  );
  return [couleurs, Math.round(100 * luminosite)];
}

test('red, then another program: dark when it starts, before it writes', async () => {
  const page = await ouvrir();
  page.lancer(`${ANNEAU}anneau.set_brightness(100)\nanneau.fill((255, 0, 0))\n`);
  await page.attendreFin('normale');
  assert.deepEqual(montre(page), [Array(8).fill([255, 0, 0]), 100]);
  page.lancer(`${ANNEAU}print('pret')\ninput()\nanneau.fill((0, 0, 255))\n`);
  await page.attendre(() => page.simulateur.etat === 'execution');
  assert.deepEqual(montre(page), [ETEINT, 39]);
  await page.attendreSortie('pret\n');
  assert.deepEqual(montre(page), [ETEINT, 39]);
  page.simulateur.repondre('');
  await page.attendreFin('normale');
  assert.deepEqual(montre(page), [Array(8).fill([0, 0, 255]), 10]);
});

test('what a program writes itself: 3 bytes stay 3, the other LEDs are dark', async () => {
  const page = await ouvrir();
  page.lancer(`${ANNEAU}anneau.fill((255, 0, 0))
led = anneau._services[0]
led.set_pixels(bytes((0, 255, 0)))
print('lus', led.get(0x02))
led.set(0x01, b'')
print('puis', led.get(0x01))
`);
  await page.attendreFin('normale');
  await page.attendreSortie("lus b'\\x00\\xff\\x00'\npuis b''\n");
  assert.deepEqual(montre(page), [[[0, 255, 0], ...ETEINT.slice(1)], 0]);
});

test('lit, then a program that never waits: the last colour is shown', async () => {
  const page = await ouvrir();
  page.lancer(`${ANNEAU}anneau.set_brightness(100)
for i in range(20):
    anneau.fill((i, 0, 0))
anneau.fill((0, 0, 255))
print('pret')
while True:
    pass
`);
  await page.attendreSortie('pret\n');
  await page.attendre(() => montre(page)[0][0][2] === 255, 'the last colour');
  assert.deepEqual(montre(page), [Array(8).fill([0, 0, 255]), 100]);
});

test('an animation of 50 images a second: the last one is shown', async (t) => {
  const page = await ouvrir();
  const { simulateur } = page;
  // As the panel, which looks at it once an image: the whole page is not told of each one.
  const vues = new Set();
  const veille = setInterval(() => {
    if (simulateur.jacdac.modules.length === 0) return;
    const [rouge, vert] = montre(page)[0][0];
    if (rouge) vues.add(vert);
  }, 5);
  t.after(() => clearInterval(veille));
  let publications = 0;
  await page.attendre(() => simulateur.etat !== 'chargement', 'loaded');
  simulateur.abonner(() => (publications += 1));
  page.lancer(`${ANNEAU}anneau.clear()
debut = ticks_ms()
for i in range(100):
    anneau.fill((255, i, 0))
    sleep_ms(max(0, 20 * (i + 1) - ticks_diff(ticks_ms(), debut)))
print('duree', ticks_diff(ticks_ms(), debut))
`);
  await page.attendreFin('normale');
  await page.attendreSortie('duree ');
  assert.deepEqual(montre(page), [Array(8).fill([255, 99, 0]), 10]);
  t.diagnostic(`${vues.size} images of 100 came to the page, ${/duree \d+/.exec(page.sortie)}`);
  // Never more than one in 16 ms, never one that waits for the end.
  assert.ok(vues.size > 10, `${vues.size} images`);
  assert.ok(publications < 20, `the page told ${publications} times`);
});
