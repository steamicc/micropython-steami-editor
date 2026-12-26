// The modules of kit A that the page describes (kitA/), with all that is real but the browser: the
// room of an extension, then the engine in its worker and the library (page.banc.mjs).
//
// The first tests are also what refuses a description that never ends: in the page it would hold
// the tab, and no timeout of a test stops it. Each one is played in a worker first, and nothing here
// imports kitA/ before that.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { afterEach } from 'node:test';
import { decrire } from '../bus/phrases.mjs';
import { nouvelAir } from './banc.mjs';
import { creerAppareil } from './extensions/appareil.mjs';
import { creerBranchementJacdac, ouvrirPiece } from './extensions/piece.banc.mjs';
import { creerMemoire } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);

const PIECE_MS = 5000;

// By kind: its file, and what the pupil does with its panel, [id, value].
const JEUX = {
  Slider: { fichier: 'slider.mjs', gestes: Array.from({ length: 101 }, (_, v) => ['position', v]) },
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

// The registers once it is there, after each gesture, and started afresh after the last one.
// joue: an appareil, or jouer(). fini(): all that was asked for has been done.
async function relever(joue, externes, gestes, fini = async () => {}) {
  const releves = [];
  const noter = async (quoi) => {
    await fini();
    assert.equal(joue.arret, null, joue.arret?.detail);
    releves.push([quoi, registresDe(externes)]);
  };
  await noter('start');
  for (const [id, valeur] of gestes) {
    assert.equal(joue.agir(id, valeur), null);
    await noter(`${id} ${valeur}`);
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
    branchements: { jacdac: creerBranchementJacdac({ externes }) },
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
    return await relever(appareil, externes, gestes, () => aTemps(vivant()));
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

// Imports kitA/: only what has come back from its room is played here.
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
      .map(([quoi, lus], i) => [
        quoi,
        Object.fromEntries(Object.keys(ici[i][1]).map((nom) => [nom, lus[nom]])),
      ]);
    assert.deepEqual(memes, ici);
    const distincts = new Set(ici.map(([, lus]) => JSON.stringify(lus)));
    assert.ok(distincts.size > 1, `${genre}: its gestures change nothing`);
  }
});

// A page whose program starts with these modules of kit A, as simulateur.mjs will do it. The
// program names no class of the kit: the engine would plug its own.
async function ouvrir() {
  const { creerModulesKitA } = await chargerKitA();
  const page = ouvrirPage({ air: nouvelAir() });
  const kit = creerModulesKitA({ externes: page.externes });
  return Object.assign(page, {
    kit,
    lancerAvec(cles, programme) {
      assert.deepEqual(kit.accorder(cles, { neuf: true }), []);
      page.lancer(`import jacdac
from time import sleep_ms, ticks_diff, ticks_ms
Curseur = getattr(jacdac, 'Sli' + 'der')
${programme}`);
    },
    regler(cle, v) {
      const { panneau } = kit.liste.find((m) => m.cle === cle);
      assert.equal(panneau.agir('position', v), null);
    },
  });
}

const EXTENSION = `export default {
  interface: 2, nom: 'Potard', branchements: ['jacdac'],
  demarrer({ jacdac }) {
    jacdac.brancher({ services: [{ service: 'potentiometer', valeurs: { position: 0.8 } }] });
  },
};`;

test('an extension added first does not change the order of devices()', async () => {
  const page = await ouvrir();
  const PROGRAMME = "getattr(jacdac, 'dev' + 'ices')()\nprint('fini')\n";
  const ids = async () => {
    page.lancerAvec(['Slider1', 'Slider2'], PROGRAMME);
    await page.attendreFin('normale');
    await page.attendreSortie('fini\n');
    return page.sortie.match(/^[0-9a-f]{16}/gm);
  };
  await page.ajouterAppareil(EXTENSION);
  const lus = await ids();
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
  page.kit.accorder(['Slider1', 'Slider2'], { neuf: true });
  page.regler('Slider1', 20);
  page.regler('Slider2', 60);
  page.lancerAvec(
    ['Slider1', 'Slider2'],
    `curseurs = [Curseur(i) for i in range(3)]
print('lus', [round(c.position()) for c in curseurs])
while round(curseurs[0].position()) != 40:
    sleep_ms(20)
print('puis', [round(c.position()) for c in curseurs])
`,
  );
  await page.attendreSortie('lus [20, 60, 80]\n');
  assert.deepEqual(
    page.kit.liste.map(({ nom }) => nom),
    ['Slider 1', 'Slider 2'],
  );
  page.regler('Slider1', 40);
  await page.attendreFin('normale');
  await page.attendreSortie('puis [40, 60, 80]\n');
});

test('unplugged, then plugged again while a program reads: never 0, the cursor is at 60', async () => {
  const page = await ouvrir();
  page.kit.accorder(['Slider1'], { neuf: true });
  page.regler('Slider1', 60);
  page.lancerAvec(
    ['Slider1'],
    `c = Curseur()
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
`,
  );
  await page.attendreSortie('pret 60\n');
  for (let i = 0; i < 40; i++) {
    page.kit.brancher('Slider1', false);
    await new Promise((r) => setTimeout(r, 40));
    page.kit.brancher('Slider1', true);
    await new Promise((r) => setTimeout(r, 120));
  }
  await page.attendreFin('normale');
  await page.attendreSortie("vus True [b'\\x00\\x99']\n");
});

// Read, then unplugged and asked again, by the program itself. nom: the class, as it writes it.
const LU_PUIS_DEBRANCHE = (nom) => `c = ${nom}()
print('lu', round(c.position()))
sleep_ms(400)
c.position()
print('fini')
`;

test('the exchanges of the line: the same ones as with the Slider of the engine', async () => {
  const ENTETE = 'import jacdac\nfrom jacdac import Slider\nfrom time import sleep_ms\n';
  const parLaPage = await ouvrir();
  const parLeMoteur = ouvrirPage({ air: nouvelAir() });
  const releves = [];
  for (const [page, lancer, regler, debrancher] of [
    [
      parLeMoteur,
      () => parLeMoteur.lancer(ENTETE + LU_PUIS_DEBRANCHE('Slider')),
      () => parLeMoteur.simulateur.regler('Slider1', 60),
      () => parLeMoteur.simulateur.brancherJacdac('Slider1', false),
    ],
    [
      parLaPage,
      () => parLaPage.lancerAvec(['Slider1'], LU_PUIS_DEBRANCHE('Curseur')),
      () => {
        parLaPage.kit.accorder(['Slider1'], { neuf: true });
        parLaPage.regler('Slider1', 60);
      },
      () => parLaPage.kit.brancher('Slider1', false),
    ],
  ]) {
    regler();
    lancer();
    await page.attendreSortie('lu 60\n');
    debrancher();
    await page.attendreFin('normale');
    await page.attendreSortie('fini\n');
    const { liste } = page.simulateur.echangesJacdac;
    releves.push(
      liste.map((e) => {
        const { etat, resume, phrase, acteurs } = decrire(e);
        return [e.genre, e.classe, etat, resume, phrase, acteurs];
      }),
    );
  }
  const [moteur, page] = releves;
  assert.deepEqual(
    moteur.map(([genre, , etat]) => [genre, etat]),
    [['lecture', 'normal'], ...Array(3).fill(['lecture', 'personne'])],
  );
  assert.deepEqual(page, moteur);
});
