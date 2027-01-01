// The Jacdac modules that extensions bring, as the pupil sees them: under « Modules Jacdac », with
// their dials (src/simulateur/PanneauModules.jsx, extensions/).
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { remplir } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);
const CHARGEMENT = { timeout: 45_000 };

const J = TEXTES.simulateurJacdac;
const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const entree = (page, name) => page.getByRole('menuitem', { name, exact: true });
const cadran = (page, name) => page.getByRole('meter', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const titre = (page) => page.getByRole('heading', { name: J.titre, exact: true });
const onglet = (page, nom) => page.getByRole('tab', { name: TEXTES.simulateurOnglets[nom] });
const rangs = (page) => page.locator('.simu-appareil:visible');
const { catalogue: DU_SITE } = JSON.parse(
  readFileSync(new URL('../public/extensions/index.json', import.meta.url), 'utf8'),
);

// The class of a servo, whatever the pinned library has.
const CLASSE = `from struct import pack, unpack
from time import sleep_ms
from jacdac import Module, Service
class Bras(Service):
    CLASS = 0x12FC9103
class Servo(Module):
    _SERVICES = (Bras, Bras)
    _NAME = 'Servo'
    def _configure(self):  # the library gives the first service of a class
        self._services[1]._index = self._services[0]._index + 1
    def angle(self, sortie=0):
        lu = self._services[sortie].get(0x02) if self._bind() else None
        return unpack('<i', lu)[0] / 65536 if lu else None
    def set_angle(self, angle, sortie=0):
        if self._bind():
            self._services[sortie].set(0x02, pack('<i', int(angle * 65536)))
servo = Servo()
`;
const BOUCLE = `${CLASSE}while True:
    servo.set_angle(90)
    servo.set_angle(45.5, 1)
    print('angle', servo.angle())
    sleep_ms(100)
`;
const JACDAC = 'import jacdac\n';
const RADIO = 'import bluetooth\n';

// Two outputs; corps: what more it does with its module, champs: of each dial.
const servo = ({ corps = '', champs = '', branchements = ['jacdac'], nom = 'Servo' } = {}) =>
  `export default {
  interface: 2,
  nom: '${nom}',
  branchements: ${JSON.stringify(branchements)},
  utile: { modules: ['jacdac'] },
  demarrer({ jacdac, panneau, radio }) {
    const module = jacdac.brancher({ services: ['servo', 'servo'] });
    let agir = () => {};
    panneau.decrire([
      ...module.services.map((_, i) => ({
        type: 'cadran', id: 'bras' + i, nom: 'Sortie ' + (i + 1), min: 0, max: 180, unite: '°', ${champs}
      })),
      { type: 'bouton', id: 'b', nom: 'Agir', action: () => agir() },
    ]);
    module.services.forEach((s, i) =>
      s.surEcriture('angle', (degres) => panneau.changer('bras' + i, { valeur: degres })));
    ${corps}
  },
};
`;
const sansModule = (nom, branchements, utile = {}) =>
  `export default { interface: 2, nom: '${nom}', branchements: ${JSON.stringify(branchements)},
  utile: ${JSON.stringify(utile)}, demarrer() {} };\n`;

async function ouvrir(page, programme, adresse = '/') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    window.showOpenFilePicker = undefined;
  });
  await page.goto(adresse);
  await remplir(page, programme);
}

// By the menu of this name: J.ajouter.nom, V.ajouter.nom.
async function ajouter(page, menu, nom, code) {
  await bouton(page, menu).click(CHARGEMENT);
  const choix = page.waitForEvent('filechooser');
  await entree(page, E.parFichier).click();
  const fichier = { name: nom, mimeType: 'text/javascript', buffer: Buffer.from(code) };
  await (await choix).setFiles(fichier);
}
const executer = (page) => bouton(page, TEXTES.essayer).click();

test('a servo: added under « Modules Jacdac », its dials follow the program, unplugged, removed', async ({
  page,
}) => {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await ouvrir(page, BOUCLE);
  await expect(titre(page)).toBeVisible(CHARGEMENT);
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo());
  await expect(cadran(page, 'Sortie 1')).toHaveAttribute('aria-valuetext', '0°');
  await expect(rangs(page).getByRole('slider'), 'no distance').toHaveCount(0);
  await expect(onglet(page, 'voisins'), 'it is no neighbour').toHaveCount(0);

  await executer(page);
  await expect(sortie(page)).toContainText('angle 90', CHARGEMENT);
  const [un, deux] = [cadran(page, 'Sortie 1'), cadran(page, 'Sortie 2')];
  await expect(un).toHaveAttribute('aria-valuetext', '90°');
  await expect(un).toHaveAttribute('aria-valuenow', '90');
  await expect(un).toContainText('90°');
  await expect(deux).toHaveAttribute('aria-valuetext', '45,5°');
  // Without a speed, the needle is there at once: upright.
  await expect(un.locator('.ext-aiguille')).toHaveAttribute('transform', 'rotate(90 50 50)');

  // Its name is written once, with the buttons of the row.
  await expect(rangs(page).getByText('Servo', { exact: true })).toHaveCount(1);
  await bouton(page, J.debrancher.nom('Servo')).click();
  await expect(bouton(page, J.debranche('Servo'))).toBeVisible();
  await expect(sortie(page)).toContainText('[STeaMi] Servo: not on the Jacdac bus', {
    timeout: 10_000,
  });

  // It stays so at the next run.
  await bouton(page, TEXTES.arreter).click();
  await executer(page);
  await expect(sortie(page)).toContainText('angle None', CHARGEMENT);
  await expect(sortie(page)).not.toContainText('angle 90');
  await bouton(page, J.brancher.nom('Servo')).click();
  await expect(sortie(page)).toContainText('angle 90', { timeout: 10_000 });

  await bouton(page, V.retirer('Servo')).click();
  await expect(rangs(page)).toHaveCount(0);
  await expect(bouton(page, J.ajouter.nom)).toBeFocused();
  await expect(sortie(page)).toContainText(/angle 90[\s\S]*J01[\s\S]*angle None/, {
    timeout: 10_000,
  });
  expect(erreurs).toEqual([]);
});

test('unplugged: its dials are at rest, with the last value, until it is plugged again', async ({
  page,
}) => {
  await ouvrir(page, BOUCLE);
  const corps = `module.surBranchement((oui) =>
      module.services.forEach((_, i) => panneau.changer('bras' + i, { repos: !oui })));`;
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo({ corps }));
  await executer(page);
  const un = cadran(page, 'Sortie 1');
  await expect(un).toHaveAttribute('aria-valuetext', '90°', CHARGEMENT);
  await bouton(page, J.debrancher.nom('Servo')).click();
  await expect(un).toHaveAttribute('aria-valuetext', E.cadranRepos('90°'));
  await expect(cadran(page, 'Sortie 2')).toHaveAttribute('aria-valuetext', E.cadranRepos('45,5°'));
  // Its extension starts again: the module is still unplugged, so are its dials at rest.
  const choix = page.waitForEvent('filechooser');
  await bouton(page, E.recharger.nom('Servo')).click();
  const fichier = { name: 'servo.mjs', mimeType: 'text/javascript' };
  await (await choix).setFiles({ ...fichier, buffer: Buffer.from(servo({ corps })) });
  await expect(un).toHaveAttribute('aria-valuetext', E.cadranRepos('0°'));
  await bouton(page, J.brancher.nom('Servo')).click();
  await expect(un).toHaveAttribute('aria-valuetext', '90°', { timeout: 10_000 });
});

test('with the modules of kit A: after them; its second module has its own name and button', async ({
  page,
}) => {
  await ouvrir(
    page,
    `${CLASSE}from jacdac import Slider
curseur = Slider()
servo.set_angle(90)
print('fait', curseur.position())
while True:  # it blinks as long as the program runs
    servo.identify()
    sleep_ms(500)
`,
  );
  await ajouter(
    page,
    J.ajouter.nom,
    'servo.mjs',
    servo({ corps: "jacdac.brancher({ nom: 'Module Power', services: ['power'] });" }),
  );
  await expect(cadran(page, 'Sortie 1')).toBeVisible();
  await executer(page);
  await expect(sortie(page)).toContainText('fait', CHARGEMENT);
  await expect(page.locator('.simu-module-nom')).toHaveText(['Slider', 'Servo', 'Module Power']);
  await expect(titre(page)).toHaveCount(1);
  const module = (nom) => rangs(page).locator('.simu-module', { hasText: nom });
  await expect(module('Servo')).toHaveAttribute('data-identifie', 'true');
  await expect(module('Module Power')).not.toHaveAttribute('data-identifie');
  await bouton(page, TEXTES.arreter).click();
  await expect(module('Servo')).not.toHaveAttribute('data-identifie');

  await bouton(page, J.debrancher.nom('Module Power')).click();
  await expect(module('Power')).toContainText(J.debranche('Module Power'));
  await expect(bouton(page, J.debrancher.nom('Servo'))).toBeVisible();

  // A second servo: the buttons say which one.
  await ajouter(
    page,
    J.ajouter.nom,
    'servo.mjs',
    servo({ corps: "jacdac.brancher({ nom: 'Module Power', services: ['power'] });" }),
  );
  await expect(bouton(page, 'Servo 2')).toBeVisible();
  await expect(bouton(page, J.debrancher.nom(J.moduleDe('Module Power', 'Servo 2')))).toBeVisible();
});

test('the two menus: each its own extensions, the useful one first', async ({ page }) => {
  await ouvrir(page, `${JACDAC}${RADIO}`);
  await expect(bouton(page, J.ajouter.nom)).toBeVisible(CHARGEMENT);
  for (const [nom, branchements, utile] of [
    ['Autre', ['jacdac'], {}],
    ['Servo', ['jacdac'], { modules: ['jacdac'] }],
    ['Station', ['jacdac', 'radio'], {}],
  ]) {
    await ajouter(page, J.ajouter.nom, `${nom}.mjs`, sansModule(nom, branchements, utile));
    await expect(bouton(page, nom)).toBeVisible();
  }
  await onglet(page, 'voisins').click();
  await expect(page.getByText(V.aucunAutre, { exact: true })).toBeVisible();
  await ajouter(page, V.ajouter.nom, 'Balise.mjs', sansModule('Balise', ['radio']));
  await expect(bouton(page, 'Balise')).toBeVisible();

  const entrees = async (nom) => {
    await bouton(page, nom).click();
    const lues = await page
      .getByRole('menuitem')
      .evaluateAll((liste) => liste.map((e) => e.getAttribute('aria-label')));
    await page.keyboard.press('Escape');
    return lues.filter((lue) => !lue.startsWith('Retirer '));
  };
  const voisins = await entrees(V.ajouter.nom);
  expect(voisins).toContain('Balise, Balise.mjs');
  for (const nom of ['Autre', 'Servo', 'Station']) {
    expect(voisins.filter((lue) => lue.startsWith(nom))).toEqual([]);
  }
  await onglet(page, 'capteurs').click();
  const duSite = DU_SITE.filter((e) => e.branchements.includes('jacdac'));
  expect(await entrees(J.ajouter.nom)).toEqual([
    ...duSite.map((e) => e.nom),
    V.nomUtile('Servo, Servo.mjs'),
    'Autre, Autre.mjs',
    'Station, Station.mjs',
    E.parAdresse,
    E.parFichier,
  ]);
});

test('a device with both connections: once, under « Modules Jacdac », with its distance', async ({
  page,
}) => {
  await ouvrir(page, `${JACDAC}${RADIO}`);
  await ajouter(
    page,
    J.ajouter.nom,
    'station.mjs',
    servo({ nom: 'Station', branchements: ['jacdac', 'radio'] }),
  );
  const distance = page.getByLabel(V.distance('Station'), { exact: true });
  await expect(distance).toBeVisible();
  await distance.fill('3');
  await expect(distance).toHaveAttribute('aria-valuetext', V.metres(3));
  await onglet(page, 'voisins').click();
  // The program hears it: the page does not say that there is nobody.
  await expect(page.getByText(V.aucunAutre, { exact: true })).toBeVisible();
  await expect(rangs(page)).toHaveCount(0);
});

test('a device with both connections, without jacdac: a neighbour for a program with the radio, else hidden', async ({
  page,
}) => {
  await ouvrir(page, `${JACDAC}${RADIO}`);
  const station = servo({ nom: 'Station', branchements: ['jacdac', 'radio'] });
  await ajouter(page, J.ajouter.nom, 'station.mjs', station);
  await expect(rangs(page)).toHaveCount(1);
  const distance = page.getByLabel(V.distance('Station'), { exact: true });
  await distance.fill('3');

  // All of it goes there, as it was.
  await remplir(page, RADIO);
  await onglet(page, 'voisins').click();
  await expect(rangs(page)).toHaveCount(1);
  await expect(distance).toHaveValue('3');
  await expect(cadran(page, 'Sortie 1')).toBeVisible();
  await bouton(page, J.debrancher.nom('Station')).click();
  await expect(bouton(page, J.debranche('Station'))).toBeVisible();
  for (const phrase of [V.aucun, V.aucunAutre]) {
    await expect(page.getByText(phrase, { exact: true })).toHaveCount(0);
  }

  await remplir(page, "print('rien')\n");
  await expect(onglet(page, 'voisins')).toHaveCount(0);
  await expect(page.locator('.simu-appareil')).toHaveCount(0);
  await remplir(page, `${JACDAC}${RADIO}`);
  await expect(page.locator('.simu-appareil'), 'never twice').toHaveCount(1);
  await onglet(page, 'capteurs').click();
  await expect(bouton(page, J.debranche('Station'))).toBeVisible();

  // Added from the other menu: it is there, nothing sends the pupil elsewhere.
  await bouton(page, V.retirer('Station')).click();
  await remplir(page, RADIO);
  await onglet(page, 'voisins').click();
  await ajouter(page, V.ajouter.nom, 'station.mjs', station);
  await expect(cadran(page, 'Sortie 1')).toBeVisible();
  await expect(page.locator('.simu-voisins-note:visible')).toHaveCount(0);
  await bouton(page, V.ajouter.nom).click();
  await expect(entree(page, 'Station, station.mjs'), 'offered by the other menu').toHaveCount(0);
  await page.keyboard.press('Escape');
  await bouton(page, V.retirer('Station')).click();
  await expect(rangs(page)).toHaveCount(0);
  await expect(bouton(page, V.ajouter.nom)).toBeFocused();
  await expect(page.getByText(V.aucun, { exact: true })).toBeVisible();

  // Asked for with a program that uses neither, where a neighbour keeps the tab: both ways to it.
  await ajouter(page, V.ajouter.nom, 'balise.mjs', sansModule('Balise', ['radio']));
  await remplir(page, "print('rien')\n");
  await ajouter(page, V.ajouter.nom, 'station.mjs', station);
  await expect(page.locator('.simu-voisins-note:visible')).toHaveText(E.ailleursOuIci('Station'));
  await expect(rangs(page)).toHaveCount(1);
  await remplir(page, RADIO);
  await expect(page.locator('.simu-voisins-note:visible')).toHaveCount(0);
  await expect(rangs(page)).toHaveCount(2);
});

test('asked for in the other menu: added at its own place, and the page says where', async ({
  page,
}) => {
  await ouvrir(page, RADIO);
  await ajouter(page, V.ajouter.nom, 'servo.mjs', servo());
  const note = page.locator('.simu-voisins-note:visible');
  await expect(note).toHaveText(E.ailleurs.jacdac('Servo', false));
  await expect(rangs(page)).toHaveCount(0);
  await expect(titre(page), 'the program does not import jacdac').toHaveCount(0);

  await remplir(page, `${RADIO}${JACDAC}`);
  await expect(rangs(page)).toHaveCount(1);
  await onglet(page, 'voisins').click();
  await expect(note).toHaveText(E.ailleurs.jacdac('Servo', true));
  await onglet(page, 'capteurs').click();
  await expect(note).toHaveCount(0);

  await ajouter(page, J.ajouter.nom, 'balise.mjs', sansModule('Balise', ['radio']));
  await expect(note).toHaveText(E.ailleurs.voisins('Balise'));
  await expect(rangs(page)).toHaveCount(1);
  await onglet(page, 'voisins').click();
  await expect(bouton(page, 'Balise')).toBeVisible();
  await expect(note).toHaveCount(0);
  // The device is removed: so is the sentence.
  await bouton(page, V.retirer('Balise')).click();
  await onglet(page, 'capteurs').click();
  await expect(note).toHaveCount(0);
});

test('a program without jacdac: nothing of the modules, even those added before', async ({
  page,
}) => {
  await ouvrir(page, JACDAC);
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo());
  await expect(rangs(page)).toHaveCount(1);
  await remplir(page, "print('rien')\n");
  await expect(titre(page)).toHaveCount(0);
  await expect(bouton(page, J.ajouter.nom)).toHaveCount(0);
  await expect(rangs(page)).toHaveCount(0);
  await expect(onglet(page, 'voisins')).toHaveCount(0);
  await remplir(page, JACDAC);
  await expect(rangs(page)).toHaveCount(1);
});

const angleDe = async (page) =>
  Number(
    /rotate\(([\d.]+)/.exec(
      await cadran(page, 'Sortie 1').locator('.ext-aiguille').getAttribute('transform'),
    )[1],
  );

test('a dial with a speed: its needle moves by itself, only when it is seen', async ({ page }) => {
  await page.addInitScript(() => {
    window.images = 0;
    const demander = window.requestAnimationFrame;
    window.requestAnimationFrame = (fn) => {
      window.images += 1;
      return demander.call(window, fn);
    };
  });
  await ouvrir(page, JACDAC);
  const corps = `agir = () => {
      panneau.changer('bras0', { valeur: 170, repos: true });
    };`;
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo({ champs: 'vitesse: 10,', corps }));
  const images = () =>
    page.evaluate(async () => {
      const avant = window.images;
      await new Promise((r) => setTimeout(r, 400));
      return window.images - avant;
    });
  await expect(cadran(page, 'Sortie 1')).toBeVisible();
  await expect.poll(images, 'nothing moves').toBe(0);
  await bouton(page, 'Agir').click();
  // The value written is where it goes, at once.
  await expect(cadran(page, 'Sortie 1')).toHaveAttribute('aria-valuetext', E.cadranRepos('170°'));
  await expect(cadran(page, 'Sortie 1')).toContainText(E.repos);
  await expect.poll(() => angleDe(page)).toBeGreaterThan(1);
  await expect.poll(images, 'it moves').toBeGreaterThan(0);
  expect(await angleDe(page)).toBeLessThan(170);

  await bouton(page, 'Servo').click();
  await expect(cadran(page, 'Sortie 1')).toHaveCount(0);
  await expect.poll(images, 'folded').toBe(0);
  // The time goes on meanwhile: aiguille.test.mjs.
  await bouton(page, 'Servo').click();
  await expect.poll(images, 'seen again').toBeGreaterThan(0);
});

test('dials beside each other: level, whatever their names, and as large as the text', async ({
  page,
}) => {
  await ouvrir(page, JACDAC);
  const champs = "...(i === 0 && { nom: 'Bras de la pince', repos: true }),";
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo({ champs }));
  // Tried again as a whole: while the page changes its layout, the dials are drawn anew and
  // have no box for a moment.
  const deNiveau = async (verifierLargeur = () => {}) => {
    let largeur;
    await expect(async () => {
      const [un, deux] = await Promise.all(
        ['Bras de la pince', 'Sortie 2'].map((nom) =>
          cadran(page, nom).locator('svg').boundingBox({ timeout: 1000 }),
        ),
      );
      expect(un, 'drawn').not.toBeNull();
      expect(deux, 'drawn').not.toBeNull();
      verifierLargeur(un.width);
      expect(deux.x, 'beside').toBeGreaterThan(un.x + un.width);
      expect(Math.abs(un.y - deux.y)).toBeLessThan(1);
      largeur = un.width;
    }).toPass({ timeout: 15_000 });
    return largeur;
  };
  const largeur = await deNiveau();
  await bouton(page, TEXTES.presentation).click();
  await deNiveau((l) => expect(l).toBeGreaterThan(largeur * 1.2));
  await bouton(page, TEXTES.presentation).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await deNiveau((l) => expect(l).toBeLessThan(largeur));
});

test('the form of an address, when the program changes: the focus stays in the code', async ({
  page,
}) => {
  await ouvrir(page, `print(1)\n${JACDAC.trim()}`);
  await bouton(page, J.ajouter.nom).click(CHARGEMENT);
  await entree(page, E.parAdresse).click();
  const champ = page.getByLabel(E.adresse, { exact: true });
  await expect(champ).toBeFocused();
  await champ.fill('https://github.com/a/b');
  const code = page.locator('.cm-content');
  await code.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Backspace');
  await expect(champ).toHaveCount(0);
  await page.keyboard.type('c');
  await expect(champ).toHaveValue('https://github.com/a/b');
  await expect(code).toBeFocused();
  // Asked for again: there.
  await bouton(page, J.ajouter.nom).click();
  await entree(page, E.parAdresse).click();
  await expect(champ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bouton(page, J.ajouter.nom)).toBeFocused();
});

test('a dial for a reader who wants no motion: the needle is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ouvrir(page, JACDAC);
  const corps = "agir = () => panneau.changer('bras0', { valeur: 170 });";
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo({ champs: 'vitesse: 10,', corps }));
  await bouton(page, 'Agir').click();
  await expect(cadran(page, 'Sortie 1')).toHaveAttribute('aria-valuetext', '170°');
  expect(await angleDe(page)).toBe(170);
});

// The controls of the interface 3. The line « Dits » says what the held buttons told: down, up...
const COMMANDES = `export default {
  interface: 3, nom: 'Commandes', branchements: ['jacdac'],
  demarrer({ panneau }) {
    const dits = [];
    const action = (appuye) => {
      dits.push(appuye ? 'bas' : 'haut');
      panneau.changer('dits', { valeur: dits.join(' ') });
    };
    const montrer = (visible) => () => panneau.changer('a', { visible });
    panneau.decrire([
      { type: 'touche', id: 'a', nom: 'Appuyer', action },
      { type: 'touche', id: 'b', nom: 'Gauche' },
      { type: 'bouton', id: 'c', nom: 'Droite' },
      { type: 'valeur', id: 'dits', nom: 'Dits' },
      { type: 'bouton', id: 'cacher', nom: 'Cacher', action: montrer(false) },
      { type: 'bouton', id: 'montrer', nom: 'Montrer', action: montrer(true) },
      { type: 'groupe', id: 'g', nom: 'Plus', ouvert: true, contenu: [
        { type: 'touche', id: 'dedans', nom: 'Dedans', action } ] },
      { type: 'leds', id: 'anneau', nom: 'Anneau', forme: 'anneau', nombre: 8,
        valeur: Uint8Array.of(255, 0, 0, 0, 255, 0) },
      { type: 'leds', id: 'bande', nom: 'Bande', nombre: 60, luminosite: 0.5 },
    ]);
  },
};
`;

test('a held button: held as long as it is pressed, whatever presses it, and always released', async ({
  page,
}) => {
  await ouvrir(page, JACDAC);
  await ajouter(page, J.ajouter.nom, 'commandes.mjs', COMMANDES);
  const touche = bouton(page, 'Appuyer');
  const dits = rangs(page).locator('.ext-valeur strong');
  await expect(touche).toHaveAttribute('aria-pressed', 'false');
  let fois = 0;
  const tenir = async (quoi, appuyer, lacher, cible = touche) => {
    const avant = 'bas haut '.repeat(fois);
    await test.step(quoi, async () => {
      await appuyer();
      await expect(cible).toHaveAttribute('aria-pressed', 'true');
      await expect(dits).toHaveText(`${avant}bas`);
      await lacher();
      await expect(dits).toHaveText(`${avant}bas haut`);
    });
    fois += 1;
  };
  const relachee = () => expect(touche).toHaveAttribute('aria-pressed', 'false');
  const souris = async (cible = touche) => {
    await cible.hover();
    await page.mouse.down();
  };
  const activer = (nom) => bouton(page, nom).evaluate((e) => e.click());

  await tenir('the mouse', souris, () => page.mouse.up());
  await relachee();
  await tenir('the pointer goes out', souris, () => page.mouse.move(5, 5));
  await page.mouse.up();
  for (const cle of ['Space', 'Enter']) {
    await touche.focus();
    await tenir(
      cle,
      () => page.keyboard.down(cle),
      () => page.keyboard.up(cle),
    );
    await relachee();
  }
  await tenir(
    'the focus goes',
    () => page.keyboard.down('Space'),
    () => bouton(page, 'Montrer').focus(),
  );
  await relachee();
  await page.keyboard.up('Space');
  await tenir('the window is no longer the active one', souris, () =>
    page.evaluate(() => window.dispatchEvent(new Event('blur'))),
  );
  await relachee();
  await page.mouse.up();
  await tenir('the page is hidden', souris, () =>
    page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    }),
  );
  await relachee();
  await page.mouse.up();
  await tenir('the extension hides it', souris, () => activer('Cacher'));
  await expect(touche).toHaveCount(0);
  await page.mouse.up();
  await activer('Montrer');
  await relachee();
  const dedans = bouton(page, 'Dedans');
  await tenir(
    'its group is folded',
    () => souris(dedans),
    () => activer('Plus'),
    dedans,
  );
  await expect(dedans).toHaveCount(0);
  await page.mouse.up();

  // A screen reader: a click alone.
  const duree = await touche.evaluate(async (e) => {
    const attendre = async (valeur) => {
      while (e.getAttribute('aria-pressed') !== valeur) await new Promise(requestAnimationFrame);
      return performance.now();
    };
    e.click();
    const debut = await attendre('true');
    return (await attendre('false')) - debut;
  });
  expect(duree).toBeGreaterThan(80);
  await expect(dits).toHaveText('bas haut '.repeat(fois + 1).trim());
});

test('a held button in the options of a field: released too when the field goes', async ({
  page,
}) => {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await ouvrir(page, JACDAC);
  const code = `export default {
  interface: 3, nom: 'Options', branchements: ['jacdac'],
  demarrer({ panneau }) {
    const dits = [];
    const action = (appuye) => {
      dits.push(appuye ? 'bas' : 'haut');
      panneau.changer('dits', { valeur: dits.join(' ') });
    };
    panneau.decrire([
      { type: 'champ', id: 'champ', nom: 'Message', bouton: 'Envoyer', options: [
        { type: 'touche', id: 'a', nom: 'Appuyer', action } ] },
      { type: 'valeur', id: 'dits', nom: 'Dits' },
      { type: 'bouton', id: 'cacher', nom: 'Cacher',
        action: () => panneau.changer('champ', { visible: false }) },
    ]);
  },
};
`;
  await ajouter(page, J.ajouter.nom, 'options.mjs', code);
  const touche = bouton(page, 'Appuyer');
  const dits = rangs(page).locator('.ext-valeur strong');
  await touche.hover();
  await page.mouse.down();
  await expect(touche).toHaveAttribute('aria-pressed', 'true');
  await expect(dits).toHaveText('bas');
  await page.mouse.up();
  await expect(touche).toHaveAttribute('aria-pressed', 'false');
  await expect(dits).toHaveText('bas haut');

  await page.mouse.down();
  await expect(dits).toHaveText('bas haut bas');
  await bouton(page, 'Cacher').evaluate((e) => e.click());
  await expect(touche).toHaveCount(0);
  await expect(dits).toHaveText('bas haut bas haut');
  await page.mouse.up();
  expect(erreurs).toEqual([]);
});

test('three buttons on a line; a ring and a strip: drawings with their sentence', async ({
  page,
}) => {
  await ouvrir(page, JACDAC);
  await ajouter(page, J.ajouter.nom, 'commandes.mjs', COMMANDES);
  await expect(bouton(page, 'Appuyer')).toBeVisible();
  await expect(async () => {
    const boites = await Promise.all(
      ['Appuyer', 'Gauche', 'Droite'].map((nom) =>
        bouton(page, nom).boundingBox({ timeout: 1000 }),
      ),
    );
    for (const i of [1, 2]) {
      const [avant, boite] = [boites[i - 1], boites[i]];
      expect(Math.abs(boite.y - avant.y)).toBeLessThan(1);
      expect(boite.x - avant.x - avant.width).toBeCloseTo(8, 0);
    }
  }).toPass({ timeout: 15_000 });

  const image = (nom, ...reste) =>
    rangs(page).getByRole('img', { name: E.leds(nom, ...reste), exact: true });
  const [anneau, bande] = [image('Anneau', 8, 100), image('Bande', 60, 50)];
  const leds = anneau.locator('.simu-anneau-led');
  await expect(leds).toHaveCount(8);
  await expect(leds.nth(0)).toHaveAttribute('fill', 'rgb(255, 0, 0)');
  await expect(leds.nth(1)).toHaveAttribute('fill', 'rgb(0, 255, 0)');
  await expect(leds.nth(2)).toHaveAttribute('fill', 'rgb(0, 0, 0)');
  await expect(bande.locator('.simu-anneau-led')).toHaveCount(60);
  for (const dessin of [anneau, bande]) {
    expect(await dessin.evaluate((e) => e.closest('[aria-live], [role=log]')), 'silent').toBeNull();
  }
  // The strip fits in the panel, on a phone too.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(async () => {
    const [boite, cadre] = await Promise.all(
      [bande, rangs(page)].map((e) => e.boundingBox({ timeout: 1000 })),
    );
    expect(boite.x + boite.width).toBeLessThanOrEqual(cadre.x + cadre.width + 1);
  }).toPass({ timeout: 15_000 });
});

test('stopped by an error: its row says so, its module stays', async ({ page }) => {
  await ouvrir(page, JACDAC);
  const corps = "agir = () => { throw new Error('oh'); };";
  await ajouter(page, J.ajouter.nom, 'servo.mjs', servo({ corps }));
  await bouton(page, 'Agir').focus();
  await page.keyboard.press('Enter');
  await expect(rangs(page).getByText(E.arrets.erreur, { exact: true })).toBeVisible();
  await expect(cadran(page, 'Sortie 1')).toHaveCount(0);
  await expect(bouton(page, J.debrancher.nom('Servo'))).toBeVisible();
  // The button that was used is gone: the focus stays in the row.
  await expect(bouton(page, 'Servo')).toBeFocused();
  await bouton(page, E.relancer.nom('Servo')).focus();
  await page.keyboard.press('Enter');
  await expect(cadran(page, 'Sortie 2')).toBeVisible();
  await expect(bouton(page, 'Servo')).toBeFocused();
});

test('came alone, a module unplugged by the pupil: so at the next program, until they plug it', async ({
  page,
}) => {
  // The servo of the site, with its power module.
  await ouvrir(
    page,
    `from jacdac import Servo
from time import sleep_ms
servo = Servo()
while True:
    servo.set_angle(90)
    print('tour')
    sleep_ms(200)
`,
  );
  const POWER = 'plug in the Jacdac Power module (J05)';
  await executer(page);
  await expect(sortie(page)).toContainText('tour', CHARGEMENT);
  await expect(sortie(page)).not.toContainText('J05');
  const debrancher = page.getByRole('button', { name: /^Débrancher .*Power/ });
  const brancher = page.getByRole('button', { name: /^Brancher .*Power/ });
  await bouton(page, TEXTES.arreter).click();
  await debrancher.click();
  await expect(brancher).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await executer(page);
    await expect(sortie(page)).toContainText(POWER, { timeout: 15_000 });
    await expect(brancher).toBeVisible();
    await bouton(page, TEXTES.arreter).click();
  }
  await brancher.click();
  await executer(page);
  await expect(sortie(page)).toContainText('tour', { timeout: 15_000 });
  await expect(sortie(page)).not.toContainText('J05');
  await expect(debrancher).toBeVisible();
});

test('two objects of a class, two modules: each its own, one unplugged leaves the other', async ({
  page,
}) => {
  // The relay of the site, which comes alone: one module for each object.
  await ouvrir(
    page,
    `from jacdac import Relay
from time import sleep_ms
lampe = Relay(0)
pompe = Relay(1)
while True:
    lampe.on()
    pompe.off()
    print('etats', lampe.is_on(), pompe.is_on())
    sleep_ms(200)
`,
  );
  await executer(page);
  await expect(sortie(page)).toContainText('etats True False', CHARGEMENT);
  const module = (nom) => page.getByRole('group', { name: nom, exact: true });
  const [ferme, ouvert] = [/Contact fermé/, /Contact ouvert/];
  const etats = () =>
    Promise.all(
      ['Relay 1', 'Relay 2'].map(async (nom) => ferme.test(await module(nom).textContent())),
    );
  await expect.poll(async () => (await etats()).sort()).toEqual([false, true]);
  const [un, autre] = (await etats())[0] ? ['Relay 1', 'Relay 2'] : ['Relay 2', 'Relay 1'];

  // The one that is closed goes: the other object keeps its own module, still open.
  await bouton(page, J.debrancher.nom(un)).click();
  await expect(sortie(page)).toContainText('etats False False', { timeout: 10_000 });
  await expect(module(un)).not.toContainText(ferme);
  await expect(module(autre)).toContainText(ouvert);
  await expect(bouton(page, J.debrancher.nom(autre))).toBeVisible();
  await bouton(page, J.brancher.nom(un)).click();
  await expect(module(un)).toContainText(ferme, { timeout: 10_000 });
  await expect(module(autre)).toContainText(ouvert);
  await bouton(page, TEXTES.arreter).click();

  // One object left in the program: one module.
  await remplir(page, "from jacdac import Relay\nlampe = Relay()\nprint('allumee', lampe.on())\n");
  await executer(page);
  await expect(sortie(page)).toContainText('allumee', CHARGEMENT);
  await expect(module('Relay 2')).toHaveCount(0);
  await expect(bouton(page, J.debrancher.nom('Relay'))).toBeVisible();
});

// The built site, whose catalogue has a winch too, a module that the pinned one does not have. site.code:
// that of its extension, null for a network that fails, 'muet' for one that never answers; site.lus: how many times it was read.
async function servirAvecTreuil(depuis, code) {
  const site = { code, lus: 0 };
  const entree = { id: 'treuil', nom: 'Treuil', branchements: ['jacdac'] };
  const utile = { classes: ['Treuil'], fonctions: [], modules: [] };
  const premier = DU_SITE[0].id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Vite/Rolldown folds __EXTENSIONS__.catalogue into a bare array literal;
  // match the opening of the catalog array via its first entry rather than `catalogue:[`.
  const debutCatalogue = new RegExp(`\\[\\{(?:"id"|id):['"\`]${premier}['"\`]`);
  const ajout = `[${JSON.stringify({ ...entree, utile })},`;
  const serveur = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, depuis);
    if (pathname === '/extensions/treuil.mjs') {
      site.lus += 1;
      if (site.code === 'muet') return;
      if (site.code === null) res.writeHead(503).end();
      else res.setHeader('Content-Type', 'text/javascript').end(site.code);
      return;
    }
    const reponse = await fetch(new URL(req.url, depuis));
    const contenu = Buffer.from(await reponse.arrayBuffer());
    res.writeHead(reponse.status, { 'Content-Type': reponse.headers.get('content-type') ?? '' });
    const texte = extname(pathname) === '.js' ? contenu.toString() : '';
    res.end(
      texte && debutCatalogue.test(texte)
        ? texte.replace(debutCatalogue, (m) => `${ajout}${m.slice(1)}`)
        : contenu,
    );
  });
  await new Promise((r) => serveur.listen(0, 'localhost', r));
  site.adresse = `http://localhost:${serveur.address().port}/`;
  site.fermer = () => {
    serveur.closeAllConnections();
    return new Promise((r) => serveur.close(r));
  };
  return site;
}
const avecSite = test.extend({
  site: async ({ baseURL }, use) => {
    const site = await servirAvecTreuil(baseURL, servo({ nom: 'Treuil' }));
    await use(site);
    await site.fermer();
  },
});
// One write, which is lost when the module is not there.
const NOMME = `${CLASSE.replace('servo = Servo()\n', '').replaceAll('Servo', 'Treuil')}import jacdac
jacdac.Treuil = Treuil
jacdac.Treuil().set_angle(90)
print('fini')
`;

avecSite(
  'a module of the site that the program names: there without a click, gone with it, not back once removed',
  async ({ page, site }) => {
    await ouvrir(page, NOMME, site.adresse);
    await executer(page);
    await expect(sortie(page)).toContainText('fini', CHARGEMENT);
    await expect(cadran(page, 'Sortie 1')).toHaveAttribute('aria-valuetext', '90°');
    await expect(sortie(page)).not.toContainText('J01');
    await expect(rangs(page)).toHaveCount(1);

    // Again: the same one.
    await executer(page);
    await expect(sortie(page)).toContainText('fini', CHARGEMENT);
    await expect(rangs(page)).toHaveCount(1);
    expect(site.lus).toBe(1);

    // It is there until a program that does not name it is launched.
    await remplir(page, `${JACDAC}print('rien')\n`);
    await expect(rangs(page)).toHaveCount(1);
    await executer(page);
    await expect(sortie(page)).toContainText('rien', CHARGEMENT);
    await expect(rangs(page)).toHaveCount(0);

    await remplir(page, NOMME);
    await executer(page);
    await expect(rangs(page)).toHaveCount(1, CHARGEMENT);
    await expect(sortie(page)).toContainText('fini', CHARGEMENT);
    await bouton(page, V.retirer('Treuil')).click();
    await executer(page);
    await expect(sortie(page)).toContainText('J01', CHARGEMENT);
    await expect(sortie(page)).toContainText('fini');
    await expect(rangs(page)).toHaveCount(0);

    // By hand, it comes back, and stays whatever the program names.
    await bouton(page, J.ajouter.nom).click();
    await entree(page, V.nomUtile('Treuil')).click();
    await expect(cadran(page, 'Sortie 1')).toBeVisible();
    await remplir(page, `${JACDAC}print('rien')\n`);
    await executer(page);
    await expect(sortie(page)).toContainText('rien', CHARGEMENT);
    await expect(rangs(page)).toHaveCount(1);
  },
);

avecSite(
  'a module that cannot be loaded: the page says it, the program runs without it',
  async ({ page, site }) => {
    site.code = null;
    await ouvrir(page, NOMME, site.adresse);
    await executer(page);
    await expect(sortie(page)).toContainText('J01', CHARGEMENT);
    await expect(sortie(page)).toContainText('fini');
    const absent = page.getByRole('alert').filter({ hasText: E.absent('Treuil') });
    await expect(absent).toBeVisible();
    await expect(rangs(page)).toHaveCount(0);

    site.code = servo({ nom: 'Treuil' });
    await executer(page);
    await expect(cadran(page, 'Sortie 1')).toHaveAttribute('aria-valuetext', '90°', CHARGEMENT);
    await expect(absent).toHaveCount(0);
  },
);

avecSite(
  'a network that never answers: the program starts, then the page says it, and tries again',
  async ({ page, site }) => {
    site.code = 'muet';
    await ouvrir(page, NOMME, site.adresse);
    await executer(page);
    await expect(sortie(page)).toContainText('J01', CHARGEMENT);
    const absent = page.getByRole('alert').filter({ hasText: E.absent('Treuil') });
    await expect(absent).toBeVisible({ timeout: 12_000 });

    site.code = servo({ nom: 'Treuil' });
    await executer(page);
    await expect(cadran(page, 'Sortie 1')).toHaveAttribute('aria-valuetext', '90°', CHARGEMENT);
    await expect(absent).toHaveCount(0);
  },
);

avecSite(
  'the wait for a module: 3 s at most, and « Arrêter » cancels the run',
  async ({ page, site }) => {
    const lent = `export default { interface: 2, nom: 'Treuil', branchements: ['jacdac'],
  demarrer: () => new Promise(() => {}) };`;
    site.code = lent;
    await ouvrir(page, "print('un')\n", site.adresse);
    // The engine is there: only the module is awaited.
    await executer(page);
    await expect(sortie(page)).toContainText('un', CHARGEMENT);
    await remplir(page, NOMME);
    await executer(page);
    await expect(rangs(page)).toHaveCount(1, CHARGEMENT);
    await bouton(page, TEXTES.arreter).click();
    await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
    await expect(sortie(page)).not.toContainText('J01', { timeout: 100 });
    await executer(page);
    await expect(sortie(page)).toContainText('J01', { timeout: 15_000 });
    await expect(sortie(page)).toContainText('fini');
  },
);
