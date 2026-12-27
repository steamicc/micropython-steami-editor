// The observation of a line of main.py from the Analyseur logique tab: on the board (the fake
// one prints the messages of the observer) and in the simulator.
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { formaterMesure } from '../src/analyseur/unites.mjs';
import absente from '../src/bus/captures/absente-v1c.json' with { type: 'json' };
import vraies from '../src/bus/captures/jacdac-observations-v1b.json' with { type: 'json' };
import sansReponse from '../src/bus/captures/jacdac-sans-reponse-v1c.json' with { type: 'json' };
import lecture from '../src/bus/captures/lecture-v1c.json' with { type: 'json' };
import bonjour from '../src/bus/captures/serie-bonjour-v1c.json' with { type: 'json' };
import spi from '../src/bus/captures/spi-observations-v1c.json' with { type: 'json' };
import { decoderI2c } from '../src/bus/i2c.mjs';
import { decoderSerie } from '../src/bus/serie.mjs';
import { crc16, trame } from '../src/simulateur/puces/ligneJacdac.mjs';
import { TEXTES_BUS as T } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir, verifierEnVue } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);

const MESURES = `from steami import Temperature
from time import sleep
t = Temperature()

while True:
    v = t.read()
    sleep(1)
`;

// A program that ends: what the board says at the end arrives.
const UNE_FOIS = `from steami import Temperature
t = Temperature()
v = t.read()
`;

// The messages of the observer for one capture.
function capture(passage, { suites = lecture.suites, ...entete } = {}) {
  const octets = [];
  let points = 0;
  for (const [niveau, duree] of suites) {
    points += duree;
    for (let reste = duree; reste > 0; reste -= 16383) {
      const mot = (niveau << 14) | Math.min(reste, 16383);
      octets.push(mot & 255, mot >> 8);
    }
  }
  const messages = [
    {
      ...{ type: 'capture', ligne: 6, passage, f: lecture.frequence, n: points },
      // ligne: 3 for UNE_FOIS.
      ...{ us: Math.round((points * 1e6) / lecture.frequence), pleine: 0, defaut: 0 },
      ...entete,
    },
  ];
  for (let i = 0; i < octets.length; i += 240) {
    const d = Buffer.from(octets.slice(i, i + 240)).toString('base64');
    messages.push({ type: 'suites', d });
  }
  messages.push({ type: 'capture_fin', k: octets.length / 2 });
  return messages;
}
const fin = (passages) => ({ type: 'fin', passages });
const MESURE = [...capture(1), ...capture(2), fin(5)];

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const liste = (page) => page.getByRole('listbox', { name: T.liste });
const lignes = (page) => liste(page).getByRole('option');
const marque = (page) => page.getByRole('group', { name: T.ligneObservee });
const observer = (page, ligne = 6) => bouton(page, T.observer(ligne));
const vue = (page) => page.locator('.observation-vue');
const S = T.signal;
const boites = (page) => page.getByRole('listbox', { name: S.octets });
const cases = (page) => boites(page).getByRole('option');
const caseChoisie = (page) => boites(page).getByRole('option', { selected: true });
const marques = (page) => page.locator('.signal-choix');
const bits = (page) => page.locator('.signal-bits button');
const codeRecu = (page) => page.evaluate(() => window.__carte.journal.codes);

// Puts the cursor on a line of the code.
async function curseur(page, ligne) {
  await page
    .locator('.cm-content .cm-line')
    .nth(ligne - 1)
    .click();
}

async function ouvrir(page, { programme = MESURES, cible = 'carte', ...options } = {}) {
  await installerFausseCarte(page, options);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(onglet(page, 'main.py')).toBeVisible();
  await remplir(page, programme);
  await bouton(page, TEXTES.cibles[cible].nom).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
}

async function observerLigne(page, ligne = 6) {
  await curseur(page, ligne);
  await observer(page, ligne).click();
}

test('the button names the line that would be observed', async ({ page }) => {
  await ouvrir(page);
  await expect(bouton(page, T.vueEchanges)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(T.observerAide)).toBeVisible();
  await curseur(page, 6);
  await expect(observer(page)).toBeEnabled();
  await expect(vue(page)).toContainText('v = t.read()');
  await curseur(page, 3);
  await expect(observer(page, 3)).toBeVisible();
  // On « while True: », the first statement that follows.
  await curseur(page, 5);
  await expect(observer(page)).toBeEnabled();
  await expect(marque(page)).toHaveCount(0);

  // Another file: greyed, with why.
  await bouton(page, TEXTES.ajouterFichier).click();
  const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
  await champ.fill('outils.py');
  await expect(champ).toHaveValue('outils.py');
  await champ.press('Enter');
  await expect(onglet(page, 'outils.py')).toHaveAttribute('aria-selected', 'true');
  await expect(bouton(page, T.observerUneLigne)).toBeDisabled();
  await expect(bouton(page, T.observerUneLigne)).toHaveAccessibleDescription(T.seulementMain);
  await expect(page.getByText(T.seulementMain)).toBeVisible();
});

test('a click marks the line and shows what the board measured', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(marque(page)).toHaveText('    v = t.read()');
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await expect(lignes(page)).toHaveCount(7);
  await expect(onglet(page, TEXTES.ongletAnalyseur)).toHaveAttribute('aria-selected', 'true');
  const codes = await codeRecu(page);
  expect(codes).toEqual([
    MESURES.replace('v = t.read()', '_steami_pt(6); v = t.read(); _steami_pt(-6, v)'),
  ]);

  // The last byte read is not acknowledged: the end of the reading.
  await lignes(page).last().click();
  await expect(vue(page)).toContainText('La carte lit 8 octets dans le BME280 (0x76)');
  await expect(vue(page)).toContainText(T.finDeLecture);

  // No message of the board in the console.
  await onglet(page, TEXTES.ongletConsole).click();
  const console_ = page.getByRole('region', { name: 'Sortie du programme' });
  await expect(console_).not.toContainText('capture');
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(lignes(page)).toHaveCount(7);

  // The mark follows its line, and goes with Essayer.
  await curseur(page, 1);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(marque(page)).toHaveText('    v = t.read()');
  await expect(page.locator('.cm-ligne-observee-numero')).toHaveText('7');
  await curseur(page, 4);
  await observer(page, 4).click();
  await expect(page.locator('.cm-ligne-observee-numero')).toHaveText('4');
  // Its program has left: Essayer before that gives the observation up.
  await expect.poll(async () => (await codeRecu(page)).length).toBe(2);
  await bouton(page, TEXTES.essayer).click();
  await expect(marque(page)).toHaveCount(0);
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(T.observerAide)).toBeVisible();
  await expect(lignes(page)).toHaveCount(0);
  // Two observations, then the program as it is written.
  await expect.poll(async () => (await codeRecu(page)).length).toBe(3);
  expect((await codeRecu(page)).at(-1)).not.toContain('_steami_pt');
});

const erreur = async (page, texte) => {
  await page.evaluate((t) => window.__carte.tracer(t), texte);
};

for (const [cas, observation, message, programme = MESURES, ligne = 6] of [
  ['nothing on the bus', [...capture(1, { suites: [[3, 5000]] }), fin(1)], T.problemes.vide(6)],
  ['a line never reached', [fin(0)], T.problemes.jamais(3), UNE_FOIS, 3],
  ['SDA held low', [...capture(1, { suites: [[1, 5000]] }), fin(1)], T.problemes.SDA()],
  ['a doubtful capture', [...capture(1, { defaut: 1 }), fin(1)], T.problemes.dma()],
  [
    'a window too short',
    [...capture(1, { suites: lecture.suites.slice(0, 500) }), fin(1)],
    T.coupee,
  ],
  ['a full memory of capture', [...capture(1, { pleine: 1 }), fin(1)], T.incomplete],
  [
    'a capture without exchanges that stops too early',
    [...capture(1, { suites: [[3, 50000]], pleine: 1 }), fin(1)],
    // 50 000 points at 2 MHz.
    T.problemes['vide-debut'](6, 25),
  ],
  [
    'a line whose end was not seen',
    [...capture(1, { s: 1 }), fin(1)],
    'La fin de la ligne n’a pas été vue : des échanges des lignes suivantes peuvent s’y trouver.',
  ],
  [
    'a line whose end was not seen, in the line of the state',
    [...capture(1, { s: 1 }), fin(1)],
    'Mesuré sur la carte · à partir de la ligne 6, 1er passage · 9 échanges',
  ],
  [
    'nothing on the internal bus, the other one not being observed',
    [...capture(1, { suites: [[3, 5000]] }), fin(1)],
    'Aucun échange sur le bus I²C interne pendant la ligne 6. Le connecteur Qwiic n’est pas observé.',
  ],
  ['not enough memory', [{ type: 'memoire' }], T.problemes.memoire()],
  ['a board restarted', [{ type: 'absent' }], T.problemes.redemarree(), UNE_FOIS, 3],
]) {
  test(`the message of ${cas}`, async ({ page }) => {
    await ouvrir(page, { observation, programme });
    await curseur(page, ligne);
    await observer(page, ligne).click();
    await expect(vue(page).getByText(message, { exact: true })).toBeVisible();
    if (cas.endsWith('too early')) {
      await expect(vue(page).locator('.echanges-probleme')).toHaveCount(1);
    }
  });
}

test('an address that nobody answers, and the error of the program', async ({ page }) => {
  await ouvrir(page, {
    programme: UNE_FOIS,
    observation: [
      ...capture(1, { ligne: 3, suites: absente.suites, f: absente.frequence }),
      fin(1),
    ],
  });
  await erreur(
    page,
    'Traceback (most recent call last):\n  File "<stdin>", line 3, in <module>\nOSError: [Errno 19] ENODEV\n',
  );
  await curseur(page, 3);
  await observer(page, 3).click();
  // The error shows the console; the exchanges are still there.
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await lignes(page).first().click();
  await expect(vue(page)).toContainText(
    'Personne ne répond à l’adresse 0x77. Vérifier l’adresse et le câblage.',
  );
});

test('a doubtful exchange shows no byte', async ({ page }) => {
  // A pulse of the clock of a single point, in the middle.
  const suites = lecture.suites.map((s) => [...s]);
  const i = suites.findIndex(([niveau, duree], rang) => rang > 40 && niveau & 1 && duree > 1);
  suites[i][1] = 1;
  await ouvrir(page, { observation: [...capture(1, { suites }), fin(1)] });
  await observerLigne(page);
  await lignes(page).filter({ hasText: 'décodage douteux' }).first().click();
  await expect(vue(page).getByText(T.illisible, { exact: true })).toBeVisible();
  await expect(boites(page)).toHaveCount(0);
  // The signal stays to be looked at, without any byte on it, nor a duration.
  await expect(page.getByText(S.mesureSans, { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: S.traceMesure })).toBeVisible();
  await expect(page.locator('[data-octet]')).toHaveCount(0);
});

test('a program that uses the name of the mark cannot be observed', async ({ page }) => {
  await ouvrir(page, { programme: '_steami_pt = 1\n' });
  await expect(page.getByText(T.problemes.nom())).toBeVisible();
  await expect(bouton(page, T.observerUneLigne)).toBeDisabled();
});

test('Arrêter before any capture', async ({ page }) => {
  await ouvrir(page, { observation: [] });
  await observerLigne(page);
  await expect(page.getByText(T.attente(6))).toBeVisible();
  await bouton(page, TEXTES.arreter).click();
  await expect(vue(page).getByText(T.problemes['sans-capture'](6))).toBeVisible();
});

test('Arrêter in the middle of a capture', async ({ page }) => {
  const programme = `${MESURES}print('vu')\n`;
  await ouvrir(page, { programme, observation: MESURE.slice(0, 2) });
  await observerLigne(page);
  // The header has arrived once what the board prints after it shows.
  await onglet(page, TEXTES.ongletConsole).click();
  await expect(page.getByRole('region', { name: TEXTES.consoleSortie })).toContainText('vu');
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await bouton(page, TEXTES.arreter).click();
  await expect(vue(page).getByText(T.problemes.arretee())).toBeVisible();
});

test('a new observation keeps the status region, and no exchange is chosen', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await liste(page).getByRole('option').last().click();
  const etat = vue(page).getByRole('status');
  await etat.evaluate((e) => (e.dataset.meme = 'oui'));
  await bouton(page, TEXTES.arreter).click();
  // Another line, whose capture the fake board never sends: only the new run says it.
  await curseur(page, 7);
  await observer(page, 7).click();
  await expect(etat).toContainText(T.attente(7));
  await expect(etat).toHaveAttribute('data-meme', 'oui');
  await bouton(page, TEXTES.arreter).click();
  await observerLigne(page);
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await expect(liste(page).locator('[aria-selected="true"]')).toHaveCount(0);
});

test('the same gesture in the simulator marks the exchanges of the line', async ({ page }) => {
  // An exchange before the line.
  await ouvrir(page, {
    cible: 'simulateur',
    programme: MESURES.replace('t = Temperature()\n', 't = Temperature()\nt.read()\n'),
  });
  await curseur(page, 7);
  await observer(page, 7).click();
  await expect(marque(page)).toHaveText('    v = t.read()');
  const siennes = liste(page).locator('[data-observee]');
  await expect(siennes.first()).toBeVisible({ timeout: 30_000 });
  await expect(siennes.first()).toContainText(T.pendantLigne(7));
  // Those of the line of before are not.
  await expect(lignes(page).first()).not.toHaveAttribute('data-observee');
  await expect(page.getByText(T.simule)).toBeVisible();
  for (const unite of ['µs', 'ms', 'Hz']) await expect(liste(page)).not.toContainText(unite);
});

test('Enter on the button: it keeps the focus while the program runs', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await curseur(page, 6);
  await observer(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await expect(observer(page)).toBeFocused();
});

test('another passage with other exchanges: nothing is chosen', async ({ page }) => {
  await ouvrir(page, { observation: capture(1) });
  await observerLigne(page);
  await lignes(page).first().click();
  await expect(page.locator('.signal-cases')).toBeVisible();
  const passage = capture(2, { suites: absente.suites, f: absente.frequence })
    .map((m) => `\x1e${JSON.stringify(m)}`)
    .join('\r\n');
  await page.evaluate((texte) => window.__carte.imprimer(texte), passage);
  await expect(page.getByText(T.mesure(6, 2, 2))).toBeVisible();
  await expect(liste(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(page.getByText(T.choisir)).toBeVisible();
});

test('a choice made in the simulator selects nothing on the board', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await bouton(page, TEXTES.arreter).click();
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(lignes(page).nth(3)).toBeVisible({ timeout: 30_000 });
  await lignes(page).first().click();
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await expect(liste(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(page.getByText(T.choisir)).toBeVisible();
});

test('the empty view of the simulator says where the program is', async ({ page }) => {
  await ouvrir(page, { cible: 'simulateur', programme: 'from time import sleep\nsleep(60)\n' });
  await expect(page.getByText(T.vide, { exact: true })).toBeVisible();
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(T.videEnCours, { exact: true })).toBeVisible();
  await bouton(page, TEXTES.arreter).click();
  await expect(page.getByText(T.videFini, { exact: true })).toBeVisible();
});

test('in the simulator: exchanges, but none of the observed line', async ({ page }) => {
  const programme = 'from steami import Temperature\nt = Temperature()\nt.read()\nx = 1\n';
  await ouvrir(page, { cible: 'simulateur', programme });
  await curseur(page, 4);
  await observer(page, 4).click();
  await expect(vue(page).getByText(T.videLigne(4), { exact: true })).toBeVisible({
    timeout: 30_000,
  });
});

test('in the simulator: a line that cannot be marked says so', async ({ page }) => {
  await ouvrir(page, { cible: 'simulateur', programme: 'x = 1\nif x\n    pass\n' });
  await curseur(page, 1);
  await observer(page, 1).click();
  // The error opens the Console: before it, the page would leave the tab chosen here.
  await expect(page.getByRole('group', { name: TEXTES.erreurExplication })).toBeVisible({
    timeout: 30_000,
  });
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(vue(page).getByText(T.problemes.refus(1), { exact: true })).toBeVisible();
});

test('in the simulator: a line left by return says that its end was not seen', async ({ page }) => {
  const programme = `from steami import Temperature
t = Temperature()
def lire():
    return t.read()
lire()
`;
  await ouvrir(page, { cible: 'simulateur', programme });
  await curseur(page, 4);
  await observer(page, 4).click();
  await expect(vue(page).getByText(T.finNonVue, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(liste(page).locator('[data-observee]').first()).toContainText(T.aPartirDeLigne(4));
});

test('in the simulator: a line whose late exchanges are not placed is not said without any', async ({
  page,
}) => {
  const programme = `from time import sleep_ms
from steami import Temperature
t = Temperature()
def lente():
    sleep_ms(200)
    return t.read()
def lire():
    return lente()
lire()
`;
  await ouvrir(page, { cible: 'simulateur', programme });
  await curseur(page, 8);
  await observer(page, 8).click();
  await expect(vue(page).getByText(T.ligneNonReperee(8), { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(vue(page).getByText(T.videLigne(8), { exact: true })).toBeHidden();
});

const valeurs = (page) => vue(page).locator('.valeurs');

test('in the simulator: what the observed line put in its variable', async ({ page }) => {
  await ouvrir(page, { cible: 'simulateur', programme: 'for i in range(3):\n    v = i * 2\n' });
  await curseur(page, 2);
  await observer(page, 2).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(valeurs(page)).toHaveText(`${T.valeurApres(2, 3)} v = 4`, { timeout: 30_000 });
  // Not announced: it may change four times a second.
  await expect(vue(page).getByRole('status').locator('.valeurs')).toHaveCount(0);
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(valeurs(page)).toHaveCount(0);
});

test('in the simulator: an observed line that sets no variable says so', async ({ page }) => {
  await ouvrir(page, { cible: 'simulateur', programme: "print('a')\n" });
  await curseur(page, 1);
  await observer(page, 1).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(valeurs(page)).toHaveText(T.sansVariable(1));
});

test('in the simulator: a variable that is not read is not said absent', async ({ page }) => {
  await ouvrir(page, {
    cible: 'simulateur',
    programme: 'def f():\n    v = 1; return v\nf()\nprint((y := 3))\n',
  });
  for (const ligne of [2, 4]) {
    await curseur(page, ligne);
    await observer(page, ligne).click();
    await onglet(page, TEXTES.ongletAnalyseur).click();
    await expect(valeurs(page)).toHaveText(T.valeurNonLue(ligne));
  }
});

// A whole line of the list is on the screen: inside the list, itself inside the window.
const uneLigneEntiere = (page) =>
  liste(page).evaluate((ul) => {
    const l = ul.getBoundingClientRect();
    return [...ul.children].some((li) => {
      const r = li.getBoundingClientRect();
      return r.top >= l.top - 1 && r.bottom <= Math.min(l.bottom, window.innerHeight) + 1;
    });
  });

for (const [cas, programme, deborde] of [
  ['a short value', 'from steami import Temperature\nt = Temperature()\nt.read()\nv = 1\n', false],
  [
    'four long values',
    "from steami import Temperature\nt = Temperature()\nt.read()\na = b = c = d = 'x' * 60\n",
    true,
  ],
]) {
  test(`in the simulator, on a narrow screen: a line of the list stays with ${cas}`, async ({
    page,
  }) => {
    await ouvrir(page, { cible: 'simulateur', programme });
    await page.setViewportSize({ width: 390, height: 800 });
    await curseur(page, 4);
    await observer(page, 4).click();
    await onglet(page, TEXTES.ongletAnalyseur).click();
    await expect(valeurs(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Simulation terminée.')).toBeVisible();
    await expect.poll(() => uneLigneEntiere(page)).toBe(true);
    // A tab stop only to scroll.
    if (!deborde) return expect(valeurs(page)).not.toHaveAttribute('tabindex');
    await expect(valeurs(page)).toHaveAttribute('tabindex', '0');
    // A click, not focus(): in WebKit the caret would stay in the editor, and End with it.
    await valeurs(page).click();
    await expect(valeurs(page)).toBeFocused();
    await page.keyboard.press('End');
    await expect.poll(() => valeurs(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  });
}

test('in the simulator: long values are shown as text, and hold in a narrow screen', async ({
  page,
}) => {
  const programme = "a = b = c = d = '<b>' + 'x' * 60\n";
  await ouvrir(page, { cible: 'simulateur', programme });
  await page.setViewportSize({ width: 390, height: 800 });
  await curseur(page, 1);
  await observer(page, 1).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  const texte = `'<b>${'x'.repeat(37)}…`;
  await expect(valeurs(page).locator('code')).toHaveText(
    ['a', 'b', 'c', 'd'].map((nom) => `${nom} = ${texte}`),
    { timeout: 30_000 },
  );
  await expect(valeurs(page).locator('b')).toHaveCount(0);
  const deborde = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(deborde).toBe(false);
});

test('an example shown: it has to be opened before one of its lines is observed', async ({
  page,
}) => {
  await ouvrir(page);
  await onglet(page, TEXTES.ongletExemples).click();
  await page.getByRole('searchbox', { name: TEXTES.exemplesChercher }).fill('distance');
  await page.locator('button.exemple').first().click();
  await expect(vue(page).getByText(T.exempleAObserver)).toBeVisible();
  await expect(bouton(page, T.observerUneLigne)).toBeDisabled();
});

test('neither the downloaded file nor the sharing link has the marks', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  const telechargement = page.waitForEvent('download');
  await bouton(page, 'Enregistrer').click();
  const contenu = await readFile(await (await telechargement).path(), 'utf8');
  expect(contenu).toContain('v = t.read()');
  expect(contenu).not.toContain('_steami_pt');

  // The link carries the project: opened, it gives the code as it was written.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('refused')) },
    });
  });
  await bouton(page, TEXTES.partagerLien).click();
  const lien = await page.getByRole('textbox', { name: TEXTES.lienChamp }).inputValue();
  const autre = await page.context().newPage();
  await autre.goto(lien);
  await expect(autre.locator('.cm-content')).toContainText('v = t.read()');
  await expect(autre.locator('.cm-content')).not.toContainText('_steami_pt');
});

// Where a rectangle of the drawing is: [x, width].
const place = (rect) => rect.evaluate((e) => [e.x.baseVal.value, e.width.baseVal.value]);

// The last exchange of the reading: its 8 bytes.
async function ouvrirMesures(page) {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await lignes(page).last().click();
}

test('a measured exchange: its boxes, its two lines and how long it lasted', async ({ page }) => {
  await ouvrirMesures(page);
  await expect(cases(page)).toHaveCount(14);
  await expect(cases(page).first()).toHaveAccessibleName(S.debut);
  await expect(cases(page).last()).toHaveAccessibleName(S.arret);
  await expect(cases(page).nth(1)).toContainText(S.envoye('0xEC'));
  await expect(cases(page).nth(4)).toContainText(S.envoye('0xED'));
  const { debut, fin } = decoderI2c(lecture)[8];
  await expect(
    page.getByText(S.mesure(formaterMesure((fin - debut) / 1e6)), { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: S.traceMesure })).toBeVisible();
  await expect(vue(page)).toContainText(S.scl);
  await expect(vue(page)).toContainText(S.sda);
  await expect(marques(page)).toHaveCount(0);
});

test('a chosen byte shows its bits and stands out on both lines', async ({ page }) => {
  await ouvrirMesures(page);
  await cases(page).nth(2).click();
  await expect(caseChoisie(page)).toContainText('0xF7');
  await expect(marques(page)).toHaveCount(2);
  // On both lines, where the byte is.
  const zone = await place(page.locator('[data-octet="0:1"]'));
  expect(await place(marques(page).first())).toEqual(zone);
  expect(await place(marques(page).last())).toEqual(zone);
  await expect(bits(page)).toHaveText(['1', '1', '1', '1', '0', '1', '1', '1', '0']);
  await expect(vue(page)).toContainText(S.accuseDonne);
  // One bit, narrower on both lines.
  const largeur = () => marques(page).first().getAttribute('width').then(Number);
  const octet = await largeur();
  await bits(page).nth(4).click();
  await expect(bits(page).nth(4)).toHaveAttribute('aria-pressed', 'true');
  expect(await largeur()).toBeLessThan(octet / 5);
  // Over the fifth value written, inside its byte.
  const [de, large] = await place(marques(page).first());
  const valeur = Number(await page.locator('.signal-valeur').nth(4).getAttribute('x'));
  expect(valeur).toBeGreaterThan(de);
  expect(valeur).toBeLessThan(de + large);
  const [debut, longueur] = await place(page.locator('[data-octet="0:1"]'));
  expect(de).toBeGreaterThan(debut);
  expect(de + large).toBeLessThan(debut + longueur);

  // A click on a line chooses the byte.
  await page.locator('[data-octet="1:0"]').click();
  await expect(caseChoisie(page)).toContainText('0x76 L');
  await expect(vue(page)).toContainText(S.calcul('0x76', 1, '0xED'));

  // The arrows go from box to box.
  await boites(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(caseChoisie(page)).toContainText('0x52');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(caseChoisie(page)).toHaveAccessibleName(S.debut);
  await expect(vue(page)).toContainText(S.debutDit);
  await page.keyboard.press('End');
  await expect(caseChoisie(page)).toHaveAccessibleName(S.arret);
  await page.keyboard.press('ArrowLeft');
  // The last byte read: the end of the reading, no error.
  await expect(caseChoisie(page)).toContainText('0x89 fin');
  await expect(caseChoisie(page)).not.toContainText('✗');
  await expect(vue(page)).toContainText(S.accuseFin);
  // The traces follow the choice.
  await expect(marques(page).first()).toBeInViewport();
  await expect(boites(page)).toHaveAttribute(
    'aria-activedescendant',
    await caseChoisie(page).getAttribute('id'),
  );
});

test('the narrow screen holds the view', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await curseur(page, 6);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(observer(page)).toBeInViewport();
  await observer(page).click();
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await lignes(page).last().click();
  await cases(page).nth(2).click();
  await expect(marques(page)).toHaveCount(2);
  const deborde = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(deborde).toBe(false);
});

for (const [largeur, hauteur] of [
  [375, 800],
  [390, 844],
]) {
  test(`at ${largeur} px, the sentence of the chosen exchange is in view`, async ({ page }) => {
    await ouvrir(page, { observation: MESURE });
    await observerLigne(page);
    await page.setViewportSize({ width: largeur, height: hauteur });
    await lignes(page).last().click();
    await verifierEnVue(lignes(page).last());
    await verifierEnVue(page.locator('.echanges-phrase'));
  });
}

test('a run in the simulator leaves the choice made on the board', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(page.getByText(T.mesure(6, 2, 9), { exact: true })).toBeVisible();
  await lignes(page).last().click();
  const phrase = page.locator('.echanges-phrase');
  const dite = await phrase.textContent();
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(lignes(page).nth(4)).toBeVisible({ timeout: 30_000 });
  await bouton(page, TEXTES.arreter).click();
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(phrase).toHaveText(dite);
});

test('the line keeps its number when lines come above it', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(page.getByText(T.mesure(6, 2, 9), { exact: true })).toBeVisible();
  await curseur(page, 1);
  await page.keyboard.press('Home');
  await page.keyboard.type('a = 1\nb = 2\n');
  await expect(marque(page)).toHaveText('    v = t.read()');
  await expect(page.getByText(T.mesure(8, 2, 9), { exact: true })).toBeVisible();
});

test('waiting for a program that may wait for an answer: where to type it', async ({ page }) => {
  await ouvrir(page, {
    programme: "nom = input('Nom ? ')\nwhile True:\n    print(nom)\n",
    observation: [],
  });
  await observerLigne(page, 3);
  await expect(page.getByText(T.attente(3, true), { exact: true })).toBeVisible();
});

test('a cut exchange has no duration: its end was not seen', async ({ page }) => {
  await ouvrir(page, {
    observation: [...capture(1, { suites: lecture.suites.slice(0, 500) }), fin(1)],
  });
  await observerLigne(page);
  await lignes(page).filter({ hasText: 'sans fin' }).click();
  await expect(page.getByText(S.mesureSans, { exact: true })).toBeVisible();
  await expect(vue(page)).not.toContainText('durée de l’échange');
});

test('a byte chosen on the signal comes into view in the row of boxes', async ({ page }) => {
  await ouvrirMesures(page);
  const derniere = cases(page).nth(12);
  await expect(derniere).not.toBeInViewport({ ratio: 1 });
  await page.locator('[data-octet="1:8"]').click();
  await expect(derniere).toHaveAttribute('aria-selected', 'true');
  await expect(derniere).toBeInViewport({ ratio: 1 });
  // The row does not leave by the top of the detail.
  const haut = (selecteur) =>
    page.locator(selecteur).evaluate((e) => e.getBoundingClientRect().top);
  expect(await haut('.signal-cases')).toBeGreaterThanOrEqual(await haut('.echanges-detail'));
});

test('another passage: the exchange stays chosen, not its byte', async ({ page }) => {
  await ouvrir(page, { observation: capture(1) });
  await observerLigne(page);
  await lignes(page).last().click();
  await cases(page).nth(2).click();
  await bits(page).nth(4).click();
  await expect(marques(page)).toHaveCount(2);
  const passage = capture(2)
    .map((m) => `\x1e${JSON.stringify(m)}`)
    .join('\r\n');
  await page.evaluate((texte) => window.__carte.imprimer(texte), passage);
  await expect(page.getByText(T.mesure(6, 2, 9))).toBeVisible();
  await expect(cases(page)).toHaveCount(14);
  await expect(caseChoisie(page)).toHaveCount(0);
  await expect(marques(page)).toHaveCount(0);
});

const valeur = (passage, texte) => ({ type: 'valeur', ligne: 6, passage, v: [texte] });
const imprimees = (messages) => messages.map((m) => `\x1e${JSON.stringify(m)}`).join('\r\n');
const imprimer = (page, texte) => page.evaluate((t) => window.__carte.imprimer(t), texte);

test('on the board: the value of the passage shown, and the latest one', async ({ page }) => {
  await ouvrir(page, {
    observation: [...capture(1), valeur(1, '26.4'), ...capture(2), valeur(2, '26.5')],
  });
  await observerLigne(page);
  await expect(valeurs(page)).toHaveText(`${T.valeurApres(6, 2)} v = 26.5`);
  await imprimer(page, imprimees([valeur(9, '<b>27</b>')]));
  await expect(valeurs(page).locator('p')).toHaveText([
    `${T.valeurApres(6, 2)} v = 26.5`,
    `${T.derniereValeur(9)} v = <b>27</b>`,
  ]);
  await expect(valeurs(page).locator('b')).toHaveCount(0);
  await expect(vue(page).getByRole('status').locator('.valeurs')).toHaveCount(0);
});

test('on the board: a value that the DAPLink cut leaves nothing in the console', async ({
  page,
}) => {
  await ouvrir(page, { observation: [...capture(1), valeur(1, '26.4')] });
  await observerLigne(page);
  await expect(valeurs(page)).toHaveText(`${T.valeurApres(6, 1)} v = 26.4`);
  const coupee = imprimees([valeur(3, 'abcdefghij')]);
  await imprimer(page, `${coupee.slice(0, 30)}<DAPLink:Overflow>\r\n${coupee.slice(45)}\r\nvu`);
  await onglet(page, TEXTES.ongletConsole).click();
  const sortie = page.getByRole('region', { name: TEXTES.consoleSortie });
  await expect(sortie).toContainText('vu');
  for (const morceau of ['valeur', 'ghij', 'Overflow', 'passage']) {
    await expect(sortie).not.toContainText(morceau);
  }
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(valeurs(page)).toHaveText(`${T.valeurApres(6, 1)} v = 26.4`);
});

test('on the board: an observed line that sets no variable says so', async ({ page }) => {
  await ouvrir(page, { programme: "print('a')\n", observation: [] });
  await curseur(page, 1);
  await observer(page, 1).click();
  await expect(valeurs(page)).toHaveText(T.sansVariable(1));
});

// The serial line of the board, in the Série view.
const ligneSerie = T.serie.liste;
const messages = (page) => page.getByRole('listbox', { name: ligneSerie }).getByRole('option');
const signal = T.serie.signal;
const caracteres = (page) => page.getByRole('listbox', { name: signal.octets }).getByRole('option');

// The messages of the observer for one capture of the two serial lines, at 1 MHz.
const captureSerie = (ligne, { suites = bonjour.suites, ...entete } = {}) => {
  const points = suites.reduce((somme, [, n]) => somme + n, 0);
  return capture(1, { ligne, suites, f: 1e6, us: points, ...entete });
};
const BONJOUR = [...captureSerie(1), fin(1)];
const UN_MESSAGE = 'print("Bonjour")\n';

// What a V1c printed for line 2 of `v = 21` then `print("Été", v)`.
const ETE = [
  { type: 'capture', ligne: 2, passage: 1, f: 1000000, n: 1191, us: 1177, pleine: 0, defaut: 0 },
  {
    type: 'suites',
    d: 'W8AJQBHAI0AawAhACcARQAnAGkASwBpACMAJQBrACUAIwAlAEcAjQBrACUAJwBFACcAIQAnACUAawDRACcARQBjAEkAIwBJAEcARQAnACUAIwBpAEsARQBLACUAJwAhAEsAiQAnAEUAJwAlACcAiQM/A',
  },
  { type: 'capture_fin', k: 57 },
  { type: 'fin', passages: 1 },
];

async function ouvrirSerie(page, options) {
  await ouvrir(page, { programme: UN_MESSAGE, observation: BONJOUR, ...options });
  await bouton(page, T.vueSerie).click();
}

const observateurs = (page) => page.evaluate(() => window.__carte.journal.observateurs);
const DE_LA_SERIE = 'src[i] >> 2 & 3';

test('in serial: the message measured, a character chosen and its bits', async ({ page }) => {
  await ouvrirSerie(page);
  await expect(page.getByText(T.serie.observerAide, { exact: true })).toBeVisible();
  await observerLigne(page, 1);
  await expect(page.getByText(T.serie.mesure(1, 1, 1), { exact: true })).toBeVisible();
  await expect(messages(page)).toHaveCount(1);
  await expect(messages(page)).toContainText('Bonjour');
  await expect(page.locator('.cm-ligne-observee')).toHaveText('print("Bonjour")');
  expect((await observateurs(page)).map((c) => c.includes(DE_LA_SERIE))).toEqual([true]);

  await messages(page).click();
  await expect(vue(page)).toContainText('La carte envoie 9 octets');
  const [{ debut, fin: finDuMessage }] = decoderSerie(bonjour);
  const duree = formaterMesure((finDuMessage - debut) / 1e6);
  await expect(page.getByText(signal.mesure(duree), { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: signal.traceMesure })).toBeVisible();
  await expect(vue(page)).toContainText(signal.tx);
  await caracteres(page).first().click();
  await expect(caracteres(page).first()).toContainText('B');
  // 0x42 from its lightest bit, between its start and its stop.
  await expect(bits(page)).toHaveText(['0', '0', '1', '0', '0', '0', '0', '1', '0', '1']);
  await expect(marques(page)).toHaveCount(1);
  await expect(vue(page)).toContainText(signal.accord);
});

test('in serial: what a board printed for a text with accents', async ({ page }) => {
  await ouvrirSerie(page, { programme: 'v = 21\nprint("Été", v)\n', observation: ETE });
  await observerLigne(page, 2);
  await expect(page.getByText(T.serie.mesure(2, 1, 1), { exact: true })).toBeVisible();
  await expect(messages(page)).toContainText('Été 21');
});

for (const [cas, observation, message] of [
  [
    'nothing sent',
    [...captureSerie(1, { suites: [[3, 236]] }), fin(1)],
    'Aucun message de la carte vers l’ordinateur pendant la ligne 1.',
  ],
  [
    'a line that raised before printing',
    [...captureSerie(1, { suites: [[3, 28801]], s: 1 }), fin(1)],
    T.serie.problemes.vide(1),
  ],
  [
    'nothing sent when the memory is full',
    [...captureSerie(1, { suites: [[3, 50000]], pleine: 1 }), fin(1)],
    T.serie.problemes['vide-debut'](1, 50),
  ],
  [
    'a message cut',
    [...captureSerie(1, { suites: bonjour.suites.slice(0, 20), pleine: 1 }), fin(1)],
    T.serie.coupee,
  ],
  [
    'a doubtful message',
    [
      ...captureSerie(1, {
        suites: [
          [1, 100],
          [3, 100],
        ],
      }),
      fin(1),
    ],
    T.serie.apresDouteux,
  ],
  ['a line never reached', [fin(0)], T.problemes.jamais(1)],
]) {
  test(`in serial, the message of ${cas}`, async ({ page }) => {
    await ouvrirSerie(page, { observation });
    await observerLigne(page, 1);
    await expect(vue(page).getByText(message, { exact: true })).toBeVisible();
    await expect(vue(page)).not.toContainText('I²C');
  });
}

// The view shows nothing of an observation: only its help.
async function sansObservation(page, aide) {
  await expect(vue(page).getByText(aide, { exact: true })).toBeVisible();
  await expect(vue(page).getByRole('status')).toHaveText('');
  await expect(vue(page).getByRole('listbox')).toHaveCount(0);
  await expect(valeurs(page)).toHaveCount(0);
}

test('each view shows the observations of its own bus, I²C first', async ({ page }) => {
  await ouvrir(page, { observation: MESURE });
  await observerLigne(page);
  await expect(lignes(page)).toHaveCount(7);
  await bouton(page, T.vueSerie).click();
  await sansObservation(page, T.serie.observerAide);
  await bouton(page, T.vueEchanges).click();
  await expect(lignes(page)).toHaveCount(7);

  await bouton(page, TEXTES.arreter).click();
  await bouton(page, T.vueSerie).click();
  const serie = [...captureSerie(6), fin(1)];
  await page.evaluate((observation) => window.__carte.changer({ observation }), serie);
  await observerLigne(page);
  await expect(messages(page)).toHaveCount(1);
  await bouton(page, T.vueEchanges).click();
  await sansObservation(page, T.observerAide);
  await bouton(page, T.vueSerie).click();
  await expect(messages(page)).toHaveCount(1);
  expect((await observateurs(page)).map((c) => c.includes(DE_LA_SERIE))).toEqual([false, true]);
});

test('another view while the observation runs: nothing is lost', async ({ page }) => {
  await ouvrir(page, { observation: [] });
  await bouton(page, T.vueSerie).click();
  await observerLigne(page);
  await expect(page.getByText(T.serie.attente(6), { exact: true })).toBeVisible();
  await bouton(page, T.vueEchanges).click();
  await sansObservation(page, T.observerAide);
  // The capture arrives while the other view shows.
  await imprimer(page, imprimees(captureSerie(6)));
  await bouton(page, T.vueLibre).click();
  await bouton(page, T.vueSerie).click();
  await expect(page.getByText(T.serie.mesure(6, 1, 1), { exact: true })).toBeVisible();
  await expect(messages(page)).toHaveCount(1);
});

test('in serial, the board lost before and after a capture', async ({ page }) => {
  await ouvrir(page, { observation: [] });
  await bouton(page, T.vueSerie).click();
  await observerLigne(page);
  await expect(page.getByText(T.serie.attente(6))).toBeVisible();
  await page.evaluate(() => window.__carte.debrancher());
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(vue(page).getByText(T.problemes.perdue(), { exact: true })).toBeVisible();
  await bouton(page, T.vueEchanges).click();
  await sansObservation(page, T.observerAide);

  await page.evaluate(
    (observation) => {
      window.__carte.rebrancher();
      window.__carte.changer({ observation });
    },
    [...captureSerie(6), fin(1)],
  );
  await bouton(page, T.vueSerie).click();
  await observerLigne(page);
  await expect(messages(page)).toHaveCount(1);
  await page.evaluate(() => window.__carte.debrancher());
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(messages(page)).toHaveCount(1);
});

test('in serial, on a narrow screen with the keyboard only', async ({ page }) => {
  await ouvrir(page, { programme: UN_MESSAGE, observation: BONJOUR });
  await page.setViewportSize({ width: 390, height: 800 });
  await bouton(page, T.vueSerie).focus();
  await page.keyboard.press('Enter');
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+Home');
  await observer(page, 1).focus();
  await page.keyboard.press('Enter');
  await expect(messages(page)).toHaveCount(1);
  await page.getByRole('listbox', { name: ligneSerie }).focus();
  await page.keyboard.press('ArrowUp');
  await page.getByRole('listbox', { name: signal.octets }).focus();
  await page.keyboard.press('Home');
  await expect(bits(page)).toHaveCount(10);
  await bits(page).nth(2).focus();
  await page.keyboard.press('Enter');
  await expect(bits(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(marques(page)).toHaveCount(1);
  const deborde = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(deborde).toBe(false);
});

// The Jacdac line of the board, in the Jacdac view, with what a V1b sent.
const J = T.jacdac;
const listeJacdac = (page) => page.getByRole('listbox', { name: J.liste, exact: true });
const lignesJacdac = (page) => listeJacdac(page).getByRole('option');
const fond = (page) => page.getByRole('button', { name: /^Trafic de fond : / });
const lignesDeFond = (page) =>
  page.getByRole('listbox', { name: J.fond.liste }).getByRole('option');
const phrase = (page) => page.locator('.echanges-phrase');
const DU_JACDAC = 'src[i] >> 7';

const sansDebordement = async (page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);

// Observes the line of one of these programs.
async function observerJacdac(page, { programme, ligne, messages }, largeur = 1440) {
  await ouvrir(page, { programme, observation: messages });
  await bouton(page, T.vueJacdac).click();
  await curseur(page, ligne);
  await page.setViewportSize({ width: largeur, height: largeur < 500 ? 844 : 768 });
  await observer(page, ligne).click();
  // The library is installed on the board first.
  await expect
    .poll(async () => (await codeRecu(page)).length, { timeout: 60_000 })
    .toBeGreaterThan(0);
}

for (const largeur of [1366, 390]) {
  test(`in Jacdac at ${largeur} px: the reading of a sensor, its times and its value`, async ({
    page,
  }) => {
    await observerJacdac(page, vraies.boucle, largeur);
    await expect(page.getByText(J.mesure(5, 2, 1), { exact: true })).toBeVisible();
    await expect(vue(page).locator('.echanges-probleme')).toHaveCount(0);
    await expect(bouton(page, T.pasAPas)).toHaveCount(0);
    await expect(valeurs(page)).toContainText('v = 18.541016');
    await expect(fond(page)).toHaveText(/aucune trame/);
    expect((await observateurs(page)).map((c) => c.includes(DU_JACDAC))).toEqual([true]);

    await lignesJacdac(page).click();
    await expect(phrase(page)).toHaveText(
      'La carte demande sa mesure au capteur de température (module 8738). Le module répond 18,5 °C.',
    );
    await expect(page.locator('.signal-defile .signal-trame')).toHaveText(['Question', 'Réponse']);
    await expect(page.getByRole('img', { name: J.signal.traceMesure })).toBeVisible();
    await expect(vue(page)).toContainText(
      /Signal mesuré sur la carte · durée de l’échange : 1,01\d ms · délai avant la réponse : \d{3},\d µs/,
    );
    await sansDebordement(page);
  });

  test(`in Jacdac at ${largeur} px: the first call of a sensor, and the background`, async ({
    page,
  }) => {
    await observerJacdac(page, vraies.uneFois, largeur);
    await expect(page.getByText(J.mesure(3, 1, 1), { exact: true })).toBeVisible();
    await expect(vue(page).locator('.echanges-probleme')).toHaveText([
      J.pleine('12,5', 213),
      J.enBoucle,
    ]);
    // Where the messages do not all show, a shadow at the bottom tells that there are more.
    const suite = await vue(page)
      .getByRole('status')
      .evaluate((region) => ({
        cachee: region.scrollHeight > region.clientHeight,
        ombre: getComputedStyle(region).backgroundImage.includes('gradient'),
      }));
    if (largeur === 390) expect(suite.cachee).toBe(true);
    if (suite.cachee) expect(suite.ombre).toBe(true);
    await expect(lignesJacdac(page)).toHaveCount(1);
    await expect(lignesJacdac(page)).toBeInViewport();
    await expect(fond(page)).toHaveText(/1 trame$/);
    await lignesJacdac(page).click();
    await expect(phrase(page)).toContainText('« en mesure »');
    await verifierEnVue(phrase(page));
    await verifierEnVue(lignesJacdac(page));
    await expect(vue(page)).toContainText(' · délai avant l’accusé : ');
    await fond(page).click();
    await lignesDeFond(page).click();
    await expect(phrase(page)).toContainText('annonce sa présence et ses services');
    await expect(vue(page)).toContainText('Signal mesuré sur la carte · durée de la trame : 35');
    await expect(vue(page)).not.toContainText('délai avant');
    await sansDebordement(page);
  });
}

test('in Jacdac at 1440x900, two lines of the list hold under two messages', async ({ page }) => {
  await observerJacdac(page, vraies.uneFois);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(vue(page).locator('.echanges-probleme')).toHaveCount(2);
  const ligne = (await lignesJacdac(page).boundingBox()).height;
  const place = await listeJacdac(page).evaluate((e) => e.clientHeight);
  expect(place).toBeGreaterThanOrEqual(2 * ligne);
  // The messages start a line under the state, and follow each other there.
  const [etat, un, deux] = await vue(page)
    .locator('.echanges > [role=status] > p')
    .evaluateAll((ps) =>
      ps.map((p) => {
        const rects = [...p.getClientRects()];
        return { gauche: rects[0].left, haut: rects[0].top, bas: rects.at(-1).bottom };
      }),
    );
  expect(un.gauche).toBe(etat.gauche);
  expect(un.haut).toBeGreaterThanOrEqual(etat.bas - 2);
  expect(deux.haut).toBeLessThan(un.bas);
});

// The frame of this capture with a wrong byte: two runs of different lengths change places.
const illisible = (() => {
  const messages = structuredClone(vraies.attente.messages);
  const suites = messages.find((m) => m.type === 'suites');
  const octets = Buffer.from(suites.d, 'base64');
  const durees = Array.from({ length: octets.length / 2 }, (_, i) => octets.readUInt16LE(2 * i));
  const k = durees.findIndex(
    (mot, i) => i > 20 && mot >> 14 && (mot & 16383) >= 8 && (mot & 16383) < 30,
  );
  // One bit less at 1, one more at 0.
  octets.writeUInt16LE(durees[k] - 4, 2 * k);
  octets.writeUInt16LE(durees[k + 1] + 4, 2 * k + 2);
  suites.d = octets.toString('base64');
  return messages;
})();
const QUESTION_SEULE = [
  ...capture(1, { suites: sansReponse.suites, ligne: 3, f: 4e6, us: 34710, pleine: 1 }),
  fin(1),
];

for (const [cas, essai, messages, etatDuFond] of [
  ['nothing on the wire', vraies.geste, [J.problemes.vide(6)], /aucune trame/],
  ['nothing but the background', vraies.absent, [J.problemes.vide(3)], /1 trame$/],
  [
    'a capture full before any request',
    vraies.attente,
    [J.problemes['vide-debut'](3, 12.5), J.enBoucleSiModule],
    /1 trame$/,
  ],
  [
    'a doubtful frame alone',
    { ...vraies.attente, messages: illisible },
    [J.problemes['vide-debut'](3, 12.5), J.apresDouteux, J.enBoucleSiModule],
    /1 trame$/,
  ],
  [
    'a question whose reply was not seen',
    { ...vraies.uneFois, messages: QUESTION_SEULE },
    [J.sansReponse('12,5'), J.enBoucle],
    /aucune trame/,
  ],
]) {
  test(`in Jacdac, the messages of ${cas}`, async ({ page }) => {
    await observerJacdac(page, essai);
    await expect(vue(page).locator('.echanges-probleme')).toHaveText(messages);
    await expect(fond(page)).toHaveText(etatDuFond);
    for (const mot of ['I²C', 'Qwiic', 'voie série'])
      await expect(vue(page)).not.toContainText(mot);
  });
}

test('in Jacdac, a line that raised after its reading: the error, not a loop', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('DOMContentLoaded', () =>
      window.__carte.tracer(
        'Traceback (most recent call last):\r\n  File "<stdin>", line 8, in <module>\r\n  File "<stdin>", line 7, in f\r\nZeroDivisionError: divide by zero\r\n',
      ),
    );
  });
  await observerJacdac(page, vraies.erreur);
  // The page shows the error in the Console by itself.
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(J.mesure(7, 1, 1), { exact: true })).toBeVisible();
  await expect(vue(page).locator('.echanges-probleme')).toHaveText([J.enErreur]);
  await expect(lignesJacdac(page)).toContainText('18,5 °C');
});

test('in Jacdac, an unreadable frame gives its bytes only', async ({ page }) => {
  await observerJacdac(page, { ...vraies.attente, messages: illisible });
  await fond(page).click();
  await expect(lignesDeFond(page)).toContainText(T.douteux);
  await lignesDeFond(page).click();
  await expect(phrase(page)).toHaveText(J.illisible);
  await expect(vue(page).getByText(S.mesureSans, { exact: true })).toBeVisible();
});

test('in Jacdac, a packet longer than its frame: its bytes say why they are not read', async ({
  page,
}) => {
  const octets = [
    ...trame([1, 2, 3, 4, 5, 6, 7, 8], 0, [{ index: 1, commande: 0x1101, charge: [] }]),
  ];
  octets[12] = 9;
  const crc = crc16(octets, 2, octets.length);
  octets.splice(0, 2, crc & 255, crc >> 8);
  const bits = octets.flatMap((octet) =>
    [0, ...Array.from({ length: 8 }, (_, i) => (octet >> i) & 1), 1].map((bit) => [bit, 4]),
  );
  // No two runs of the same level in a row, as the board sends them.
  const suites = [];
  for (const [niveau, n] of [[1, 400], [0, 48], [1, 160], ...bits, [1, 8], [0, 48], [1, 400]]) {
    if (suites.at(-1)?.[0] === niveau) suites.at(-1)[1] += n;
    else suites.push([niveau, n]);
  }
  const us = suites.reduce((somme, [, n]) => somme + n, 0) / 4;
  const messages = [...capture(1, { suites, ligne: 1, f: 4e6, us }), fin(1)];
  await observerJacdac(page, { programme: 'x = 1\n', ligne: 1, messages });
  await fond(page).click();
  await lignesDeFond(page).click();
  await page.getByRole('listbox', { name: J.signal.octets }).getByRole('option').last().click();
  await expect(page.getByText(J.signal.dit.depasse, { exact: true })).toBeVisible();
});

test('in Jacdac, a capture that is not sure counts no frame', async ({ page }) => {
  const messages = vraies.uneFois.messages.map((m) =>
    m.type === 'capture' ? { ...m, defaut: 1 } : m,
  );
  await observerJacdac(page, { ...vraies.uneFois, messages });
  await expect(vue(page).locator('.echanges-probleme')).toHaveText([T.problemes.dma()]);
  await expect(fond(page)).toHaveCount(0);
});

test('in Jacdac: another view, another target, another line, another bus', async ({ page }) => {
  await observerJacdac(page, vraies.boucle);
  await expect(lignesJacdac(page)).toHaveCount(1);
  await lignesJacdac(page).click();
  for (const [nom, mots] of [
    [T.vueEchanges, T],
    [T.vueSerie, T.serie],
  ]) {
    await bouton(page, nom).click();
    await sansObservation(page, mots.observerAide);
    await expect(fond(page)).toHaveCount(0);
  }
  await bouton(page, T.vueJacdac).click();
  await expect(lignesJacdac(page)).toHaveCount(1);

  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await expect(page.getByText(J.vide, { exact: true })).toBeVisible();
  await expect(lignesJacdac(page)).toHaveCount(0);
  await expect(valeurs(page)).toHaveCount(0);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(page.getByText(J.mesure(5, 2, 1), { exact: true })).toBeVisible();

  // Another line, whose capture does not come: nothing stays of the one before.
  await page.evaluate(() => window.__carte.changer({ observation: [] }));
  await curseur(page, 6);
  await observer(page, 6).click();
  await expect(vue(page).locator('.echanges-probleme')).toHaveCount(1);
  await expect(lignesJacdac(page)).toHaveCount(0);
  await expect(fond(page)).toHaveCount(0);

  const serie = [...captureSerie(6), fin(1)];
  await page.evaluate((observation) => window.__carte.changer({ observation }), serie);
  await bouton(page, T.vueSerie).click();
  await observer(page, 6).click();
  await expect(messages(page)).toHaveCount(1);
  await bouton(page, T.vueJacdac).click();
  await sansObservation(page, J.observerAide);
  await expect(fond(page)).toHaveCount(0);
});

test('in Jacdac, the board lost after a capture', async ({ page }) => {
  await observerJacdac(page, vraies.boucle);
  await expect(lignesJacdac(page)).toHaveCount(1);
  await page.evaluate(() => window.__carte.debrancher());
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(lignesJacdac(page)).toHaveCount(1);
});

// The SPI bus of the board, in the SPI view, with what a V1c sent.
const SPI = T.spi;
const echangesSpi = (page) => page.getByRole('listbox', { name: SPI.liste, exact: true });
const lignesSpi = (page) => echangesSpi(page).getByRole('option');
const octetsSpi = (page) => page.getByRole('listbox', { name: SPI.signal.octets });
const DU_SPI = '0x48001010';

// Observes the line of one of these programs.
async function observerSpi(page, { programme, ligne, messages }, largeur = 1366) {
  await ouvrir(page, { programme, observation: messages });
  await bouton(page, T.vueSpi).click();
  await curseur(page, ligne);
  await page.setViewportSize({ width: largeur, height: largeur < 500 ? 844 : 768 });
  await observer(page, ligne).click();
}
const problemesSpi = (page) => vue(page).locator('.echanges-probleme');

// The only exchange of the list is chosen, once the capture is told.
async function choisirSpi(page, { ligne }, sansFin = false) {
  await expect(page.getByText(SPI.mesure(ligne, 1, 1, sansFin), { exact: true })).toBeVisible();
  await expect(lignesSpi(page)).toHaveCount(1);
  await lignesSpi(page).click();
}

for (const largeur of [1366, 390]) {
  test(`in SPI at ${largeur} px: an exchange measured, its bytes, its bits and its times`, async ({
    page,
  }) => {
    await observerSpi(page, spi.lecture, largeur);
    await choisirSpi(page, spi.lecture);
    await expect(problemesSpi(page)).toHaveCount(0);
    expect((await observateurs(page)).map((c) => c.includes(DU_SPI))).toEqual([true]);
    // No wire of the simulator, no step by step.
    await expect(page.getByRole('checkbox', { name: SPI.fil })).toHaveCount(0);
    await expect(bouton(page, T.pasAPas)).toHaveCount(0);

    await expect(phrase(page)).toContainText('La carte envoie 3 octets : ');
    await expect(page.locator('.echanges-titre')).toBeInViewport({ ratio: 0.9 });
    await expect(vue(page).locator('.signal-entetes span')).toHaveText([
      SPI.signal.envoye,
      SPI.signal.recu,
    ]);
    const colonnes = octetsSpi(page).getByRole('option');
    await expect(colonnes).toHaveCount(3);
    await colonnes.first().click();
    await expect(bits(page)).toHaveCount(16);
    await expect(vue(page)).toContainText(SPI.signal.ordre(true));
    await expect(vue(page)).not.toContainText(SPI.signal.sansReglage);
    await expect(page.getByRole('img', { name: SPI.signal.traceMesure })).toBeVisible();
    for (const nom of ['cs', 'sck', 'mosi', 'miso'])
      await expect(vue(page).locator('.signal-noms')).toContainText(SPI.signal[nom]);
    await expect(vue(page)).toContainText(/Signal mesuré sur la carte · durée de l’échange : \d/);
    await sansDebordement(page);
  });

  test(`in SPI at ${largeur} px: no selection seen`, async ({ page }) => {
    await observerSpi(page, spi.sansSelection, largeur);
    await choisirSpi(page, spi.sansSelection);
    await expect(phrase(page)).toContainText(SPI.sansSelection);
    await expect(phrase(page)).toContainText('le texte');
    await expect(octetsSpi(page).getByRole('option')).toHaveCount(3);
    await sansDebordement(page);
  });

  for (const [cas, nom, raison] of [
    ['a clock too fast', 'rapide', 'rapide'],
    ['a closed SPI', 'ferme', 'reglage'],
  ]) {
    test(`in SPI at ${largeur} px: ${cas}, the signal without the bytes`, async ({ page }) => {
      await observerSpi(page, spi[nom], largeur);
      await choisirSpi(page, spi[nom]);
      await expect(lignesSpi(page)).toContainText(T.douteux);
      await expect(phrase(page)).toHaveText(SPI.raisons[raison]);
      // Also on the low panel of a narrow screen: the start of the sentence, at least.
      await expect(page.locator('.echanges-titre')).toBeInViewport({ ratio: 0.9 });
      await expect(octetsSpi(page)).toHaveCount(0);
      await expect(page.getByRole('img', { name: SPI.signal.traceMesure })).toBeVisible();
      await expect(vue(page)).toContainText(S.mesureSans);
      await sansDebordement(page);
    });
  }

  test(`in SPI at ${largeur} px: a line that exchanges nothing`, async ({ page }) => {
    await observerSpi(page, spi.selectionSeule, largeur);
    await expect(problemesSpi(page)).toHaveText([SPI.problemes.vide(4)]);
    await expect(echangesSpi(page)).toHaveCount(0);
    await sansDebordement(page);
  });

  test(`in SPI at ${largeur} px: a transfer longer than the capture`, async ({ page }) => {
    await observerSpi(page, spi.long, largeur);
    await choisirSpi(page, spi.long);
    await expect(problemesSpi(page)).toHaveText([SPI.coupee]);
    await expect(phrase(page)).toContainText('La carte envoie au moins 613 octets');
    await expect(octetsSpi(page).getByRole('option')).toHaveCount(64);
    await sansDebordement(page);
  });

  test(`in SPI at ${largeur} px: a line left by return`, async ({ page }) => {
    await observerSpi(page, spi.retour, largeur);
    await choisirSpi(page, spi.retour, true);
    await expect(problemesSpi(page)).toHaveText([SPI.incomplete(5), SPI.finNonVue]);
    await expect(octetsSpi(page).getByRole('option')).toHaveCount(3);
    await sansDebordement(page);
  });
}

// A real capture changed: what its header says.
const avecEntete = (observation, entete) => ({
  ...observation,
  messages: observation.messages.map((m) => (m.type === 'capture' ? { ...m, ...entete } : m)),
});

// A real capture, in which the program waits, the module selected, before its first byte.
function attendreAvantHorloge(observation, attente) {
  const [entete, suites, fin, ...reste] = observation.messages;
  const lus = Buffer.from(suites.d, 'base64');
  const mots = [];
  let attendu = false;
  for (let i = 0; i < lus.length; i += 2) {
    const mot = lus.readUInt16LE(i);
    const niveau = mot >> 12;
    // The first run with the selection low.
    let duree = mot & 4095;
    if (!attendu && !(niveau & 8)) {
      attendu = true;
      duree += attente;
    }
    for (; duree > 0; duree -= 4095) mots.push((niveau << 12) | Math.min(duree, 4095));
  }
  const ecrits = Buffer.alloc(2 * mots.length);
  mots.forEach((mot, i) => ecrits.writeUInt16LE(mot, 2 * i));
  return {
    ...observation,
    messages: [
      { ...entete, n: entete.n + attente, us: entete.us + Math.round((attente * 1e6) / entete.f) },
      { ...suites, d: ecrits.toString('base64') },
      { ...fin, k: mots.length },
      ...reste,
    ],
  };
}

const defile = (page) => vue(page).locator('.signal-defile');

for (const largeur of [1366, 390]) {
  test(`in SPI at ${largeur} px: a line that raised before any exchange`, async ({ page }) => {
    const trace = `Traceback (most recent call last):\r\n  File "<stdin>", line 5, in <module>\r\nOSError: 16\r\n`;
    await page.addInitScript((t) => {
      window.addEventListener('DOMContentLoaded', () => window.__carte.tracer(t));
    }, trace);
    await observerSpi(page, spi.fermePuisEcrit, largeur);
    await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
    await onglet(page, TEXTES.ongletAnalyseur).click();
    await expect(problemesSpi(page)).toHaveText([SPI.problemes['vide-debut-erreur'](5, 5)]);
    await sansDebordement(page);
  });

  test(`in SPI at ${largeur} px: a read with a clock too fast to be seen`, async ({ page }) => {
    await observerSpi(page, spi.lectureRapide, largeur);
    await expect(problemesSpi(page)).toHaveText([SPI.problemes['vide-rapide'](4)]);
    await expect(echangesSpi(page)).toHaveCount(0);
    await sansDebordement(page);
  });

  test(`in SPI at ${largeur} px: a long signal without bytes is drawn wide`, async ({ page }) => {
    // The setting not known: 613 bytes, 20 000 points.
    const ferme = avecEntete(spi.long, { cr1: 0 });
    await observerSpi(page, ferme, largeur);
    await choisirSpi(page, ferme);
    await expect(phrase(page)).toHaveText(SPI.raisons.reglage);
    // 4 pixels for a point, so that the clock is not a solid band.
    const large = await defile(page).evaluate((e) => e.scrollWidth);
    expect(large).toBeGreaterThanOrEqual(4 * 19000);
    await sansDebordement(page);
  });

  test(`in SPI at ${largeur} px: a clock that starts late is in view`, async ({ page }) => {
    // Its selection falls in the capture: the wait is part of the exchange.
    const tardive = attendreAvantHorloge(avecEntete(spi.ferme, { cr1: 876 }), 15000);
    await observerSpi(page, tardive, largeur);
    await choisirSpi(page, tardive);
    await expect(octetsSpi(page).getByRole('option')).toHaveCount(3);
    const premier = vue(page).locator('.signal-zone').first();
    await expect(premier).toBeAttached();
    await expect
      .poll(async () => {
        const [cadre, octet] = [await defile(page).boundingBox(), await premier.boundingBox()];
        return octet.x >= cadre.x && octet.x < cadre.x + cadre.width;
      })
      .toBe(true);
    // The fall of the selection is to the left.
    expect(await defile(page).evaluate((e) => e.scrollLeft)).toBeGreaterThan(1000);
  });
}

test('in SPI at 1366 px: the list names the module in full', async ({ page }) => {
  await observerSpi(page, spi.lecture);
  await expect(lignesSpi(page)).toHaveCount(1);
  const acteurs = lignesSpi(page).locator('.echanges-acteurs');
  await expect(acteurs).toContainText(SPI.module);
  expect(await acteurs.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});

test('in SPI: what to do before an observation, and each view keeps its own', async ({ page }) => {
  await ouvrir(page, { programme: spi.lecture.programme, observation: spi.lecture.messages });
  await bouton(page, T.vueSpi).click();
  await sansObservation(page, SPI.observerAide);
  await observerLigne(page, spi.lecture.ligne);
  await expect(lignesSpi(page)).toHaveCount(1);
  await bouton(page, T.vueJacdac).click();
  await sansObservation(page, J.observerAide);
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await bouton(page, T.vueSpi).click();
  await expect(page.getByRole('checkbox', { name: SPI.fil })).toBeVisible();
  await expect(lignesSpi(page)).toHaveCount(0);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(bouton(page, T.vueSpi)).toHaveAttribute('aria-pressed', 'true');
  await expect(lignesSpi(page)).toHaveCount(1);
});
