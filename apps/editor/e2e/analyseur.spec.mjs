// The Analyseur logique tab of the bottom panel: a capture of port A pins,
// drawn as timing diagrams, measured between two cursors.
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fausseSortie } from '../src/analyseur/fausseSortie.mjs';
import { ATTENTE_FRONT_S } from '../src/analyseur/script.mjs';
import { TEXTES_BUS } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { agirLiaison } from './menuFichiers.mjs';
import { remplir, verifierNom } from './navigateurs.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const cases = (page) =>
  page.getByRole('group', { name: TEXTES.analyseurBroches }).getByRole('checkbox');
const chronogramme = (page, broche) => page.getByRole('img', { name: new RegExp(`^${broche}\\b`) });
// Their button tells them in short.
const reglages = (page) =>
  page.getByRole('button', { name: new RegExp(`^${TEXTES.analyseurReglages} : `) });
const graduation = (page) => page.locator('.analyseur-graduation');

// What the capture script prints: n samples of 1 kHz PWM at 25 % on the first
// pin (period 100 samples at 100 kHz), one nibble per sample, low one first.
// avant: how many of them come before the edge.
function capturePwm(n = 10000, avant = 0, reste = {}) {
  const niveau = (i) => (i % 100 < 25 ? 1 : 0);
  const octets = Buffer.alloc((n + 1) >> 1);
  for (let i = 0; i < n; i += 2) octets[i >> 1] = niveau(i) | (niveau(i + 1) << 4);
  return fausseSortie({ octets, n, avant, ...reste });
}

// Without a board yet, the analyser is the one of the simulator (analyseurSimule.spec.mjs).
const viserCarte = (page) => bouton(page, TEXTES.cibles.carte.nom).click();

async function ouvrir(page, options = {}) {
  await installerFausseCarte(page, { captures: [capturePwm()], ...options });
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await viserCarte(page);
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await bouton(page, TEXTES_BUS.vueLibre).click();
}

async function capturer(page) {
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(chronogramme(page, 'P1')).toBeVisible();
}

// Clicks the timing diagram of P1 at this fraction of its width.
async function cliquer(page, fraction, modifiers = []) {
  const svg = chronogramme(page, 'P1');
  const boite = await svg.boundingBox();
  await svg.click({ position: { x: boite.width * fraction, y: boite.height / 2 }, modifiers });
}

test('before the first capture: what to do, the 3.3 V reminder and the settings', async ({
  page,
}) => {
  await ouvrir(page);
  await expect(page.getByRole('heading', { name: TEXTES.analyseurVideTitre })).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurVideTexte)).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurTension)).toBeVisible();
  await expect(cases(page)).toHaveCount(8);
  await expect(page.getByRole('checkbox', { name: /^P1\b/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
  const frequence = page.getByRole('combobox', { name: TEXTES.analyseurFrequence });
  await expect(frequence.locator('option:checked')).toHaveText('100 kHz');
  const duree = page.getByLabel(TEXTES.analyseurDuree);
  await expect(duree).toHaveValue('10000');
  await expect(duree.locator('option:checked')).toHaveText('100 ms');
  await expect(page.getByLabel(TEXTES.analyseurDeclenchement)).toHaveValue('');
  await expect(bouton(page, TEXTES.analyseurCapturer)).toBeEnabled();
  await expect(bouton(page, TEXTES.analyseurTelecharger)).toHaveCount(0);
});

test('no more than 4 pins can be checked', async ({ page }) => {
  await ouvrir(page);
  for (const nom of ['P3', 'P4', 'P5']) {
    await page.getByRole('checkbox', { name: new RegExp(`^${nom}\\b`) }).check();
  }
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(4);
  const cinquieme = page.getByRole('checkbox', { name: /^P7\b/ });
  await expect(cinquieme).toBeDisabled();
  await cinquieme.click({ force: true });
  await expect(cinquieme).not.toBeChecked();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(4);
});

test('Capturer draws one timing diagram per pin and tells what was captured', async ({ page }) => {
  await ouvrir(page);
  await capturer(page);
  await expect(page.locator('.analyseur').getByRole('img')).toHaveCount(1);
  await expect(page.getByText(/10\s000 échantillons à 100 kHz \(100 ms\)\./)).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurTensionBreve)).toBeVisible();
  await expect(page.getByRole('heading', { name: TEXTES.analyseurVideTitre })).toHaveCount(0);
  expect(await page.evaluate(() => window.__carte.journal.captures)).toBe(1);
});

test('a click places A, Maj+click places B: the time between them and the duty cycle', async ({
  page,
}) => {
  // 200 samples (2 periods) over the width: a pixel is far less than a sample.
  await ouvrir(page, { captures: [capturePwm(200)] });
  await capturer(page);
  await expect(page.getByText(TEXTES.analyseurAide)).toBeVisible();
  // One whole period, from sample 50 to sample 150.
  await cliquer(page, 0.25);
  await cliquer(page, 0.75, ['Shift']);
  await expect(page.getByText(/^A 0,500 ms$/)).toBeVisible();
  await expect(page.getByText(/^B 1,500 ms$/)).toBeVisible();
  await expect(
    page.getByText(TEXTES.analyseurMesure('1,000 ms', '1,00 kHz'), { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurRapport('P1', '25'), { exact: true })).toBeVisible();
});

test('samples lost in an overflow of the DAPLink are asked for again', async ({ page }) => {
  const entiere = capturePwm(2000);
  const captures = [`${entiere.slice(0, 500)}<DAPLink:Overflow>\n${entiere.slice(900)}`];
  const renvois = [capturePwm(2000, 0, { lignes: [1, 2] })];
  await ouvrir(page, { captures, renvois });
  await capturer(page);
  await expect(page.getByText(TEXTES.analyseurEchec)).toHaveCount(0);
  const { journal } = await page.evaluate(() => ({ journal: window.__carte.journal }));
  expect(journal.captures).toBe(1);
  expect(journal.renvois).toEqual(['_la([1, 2])']);
  expect(journal.liberations).toBe(1);
});

test('Zoom avant then Tout voir change then bring back the time scale', async ({ page }) => {
  await ouvrir(page);
  await capturer(page);
  const avant = await graduation(page).textContent();
  await expect(bouton(page, TEXTES.analyseurToutVoir)).toBeDisabled();
  await bouton(page, TEXTES.analyseurZoomAvant).click();
  await expect(graduation(page)).not.toHaveText(avant);
  await bouton(page, TEXTES.analyseurToutVoir).click();
  await expect(graduation(page)).toHaveText(avant);
});

test('Télécharger (CSV) gives a CSV named after the project', async ({ page }) => {
  await ouvrir(page);
  await capturer(page);
  const telechargement = page.waitForEvent('download');
  await bouton(page, TEXTES.analyseurTelecharger).click();
  const fichier = await telechargement;
  verifierNom(fichier, 'Sans titre-analyseur.csv');
  const texte = await readFile(await fichier.path(), 'utf8');
  expect(texte.startsWith('\uFEFF')).toBe(true);
  expect(texte.slice(1).split('\r\n')[0]).toBe('temps (ms);P1');
});

test('no edge on the trigger pin: the message says what to do', async ({ page }) => {
  await ouvrir(page, { captures: ['LA:AUCUN_FRONT\n'] });
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption({
    label: TEXTES.analyseurFront('P1', 1),
  });
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(page.getByText(TEXTES.analyseurAucunFront('P1', ATTENTE_FRONT_S))).toBeVisible();
  await expect(page.locator('.analyseur').getByRole('img')).toHaveCount(0);
});

test('the capture and the settings outlive the tab and the hidden panel', async ({ page }) => {
  await ouvrir(page, { dureeCapture: 300 });
  await page
    .getByRole('combobox', { name: TEXTES.analyseurFrequence })
    .selectOption({ label: '10 kHz' });
  await page.getByLabel(TEXTES.analyseurDuree).selectOption('5000');
  await page.getByRole('checkbox', { name: /^P3\b/ }).check();
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(page.getByText(TEXTES.analyseurEnCours)).toBeVisible();
  await expect(bouton(page, TEXTES.analyseurCapturer)).toBeDisabled();
  // Left during the capture: it ends while another tab is shown.
  await onglet(page, TEXTES.ongletConsole).click();
  await expect.poll(() => page.evaluate(() => window.__carte.journal.capturesFinies)).toBe(1);
  await onglet(page, TEXTES.ongletAnalyseur).click();
  const verifier = async () => {
    await expect(chronogramme(page, 'P1')).toBeVisible();
    await expect(chronogramme(page, 'P3')).toBeVisible();
    await expect(reglages(page)).toHaveText('P1, P3 · 10 kHz · 500 ms');
    await reglages(page).click();
    await expect(
      page.getByRole('combobox', { name: TEXTES.analyseurFrequence }).locator('option:checked'),
    ).toHaveText('10 kHz');
    await expect(page.getByLabel(TEXTES.analyseurDuree)).toHaveValue('5000');
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
  };
  await verifier();
  await page.keyboard.press('Control+j');
  await expect(chronogramme(page, 'P1')).toHaveCount(0);
  await page.keyboard.press('Control+j');
  await verifier();
});

test('the tab chosen stays after the page is reloaded', async ({ page }) => {
  await ouvrir(page);
  await page.reload();
  await expect(onglet(page, TEXTES.ongletAnalyseur)).toHaveAttribute('aria-selected', 'true');
  await viserCarte(page);
  // The view opens on I²C again.
  await bouton(page, TEXTES_BUS.vueLibre).click();
  await expect(page.getByRole('heading', { name: TEXTES.analyseurVideTitre })).toBeVisible();
});

test('while a program runs: Capturer is disabled and the text says to stop it first', async ({
  page,
}) => {
  await ouvrir(page);
  await onglet(page, TEXTES.ongletConsole).click();
  await agirLiaison(page, 'connecter');
  await expect(page.locator('.etat-carte')).toHaveText('Carte connectée');
  await remplir(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(page.getByRole('region', { name: 'Sortie du programme' })).toContainText('tour');
  await onglet(page, TEXTES.ongletAnalyseur).click();
  const capturerBouton = bouton(page, TEXTES.analyseurCapturer);
  await expect(capturerBouton).toBeDisabled();
  await expect(page.getByText(TEXTES.analyseurProgrammeTourne)).toBeVisible();
  await expect(capturerBouton).toHaveAccessibleDescription(TEXTES.analyseurProgrammeTourne);
});

test('a capture waiting for an edge says which one', async ({ page }) => {
  await ouvrir(page, { dureeCapture: 1500 });
  await expect(page.getByText(TEXTES.analyseurAttenteFront('P1', 1))).toHaveCount(0);
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption({
    label: TEXTES.analyseurFront('P1', 1),
  });
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(
    page.getByRole('status').filter({ hasText: TEXTES.analyseurAttenteFront('P1', 1) }),
  ).toBeVisible();
});

test('no period is suggested between two cursors where nothing changes', async ({ page }) => {
  await ouvrir(page, { captures: [capturePwm(200)] });
  await capturer(page);
  // Samples 30 to 90: the level stays at 0.
  await cliquer(page, 0.15);
  await cliquer(page, 0.45, ['Shift']);
  await expect(
    page.getByText(TEXTES.analyseurMesure('600,0 µs', null), { exact: true }),
  ).toBeVisible();
});

test('the cursors move with the keyboard, the level at A follows', async ({ page }) => {
  await ouvrir(page, { captures: [capturePwm(200)] });
  await capturer(page);
  const repere = (nom) => page.getByRole('slider', { name: TEXTES.analyseurRepere(nom) });
  await expect(repere('A')).toHaveAttribute('aria-valuetext', TEXTES.analyseurRepereAbsent);
  await repere('A').press('Home');
  await expect(repere('A')).toHaveText('A 0,000 ms');
  await expect(page.getByText(TEXTES.analyseurNiveau('A', 1), { exact: true })).toBeVisible();
  for (let i = 0; i < 3; i += 1) await repere('A').press('PageUp');
  await expect(repere('A')).toHaveText('A 0,600 ms');
  await expect(page.getByText(TEXTES.analyseurNiveau('A', 0), { exact: true })).toBeVisible();
  await repere('B').press('End');
  await repere('B').press('ArrowLeft');
  await expect(repere('B')).toHaveText('B 1,990 ms');
});

test('Maj+arrows place the cursors on the edges, and tell what happens there', async ({ page }) => {
  await ouvrir(page, { captures: [capturePwm(200)] });
  await capturer(page);
  const repere = (nom) => page.getByRole('slider', { name: TEXTES.analyseurRepere(nom) });
  const annonce = (nom, texte) => expect(repere(nom)).toHaveAttribute('aria-valuetext', texte);
  await repere('A').press('Shift+ArrowRight');
  await annonce('A', '0,250 ms, P1 passe à 0');
  await repere('B').press('Shift+ArrowLeft');
  await annonce('B', '1,250 ms, P1 passe à 0, écart avec A : 1,000 ms');
  await expect(
    page.getByText(TEXTES.analyseurMesure('1,000 ms', '1,00 kHz'), { exact: true }),
  ).toBeVisible();
  // No edge after this one: the cursor stays.
  await repere('B').press('Shift+ArrowRight');
  await expect(repere('B')).toHaveText('B 1,250 ms');
  await repere('A').press('Home');
  await annonce('A', '0,000 ms, P1 à 1, écart avec B : 1,250 ms');
  // Up and down as right and left.
  await repere('A').press('Shift+ArrowUp');
  await expect(repere('A')).toHaveText('A 0,250 ms');
  await repere('B').press('Shift+ArrowDown');
  await expect(repere('B')).toHaveText('B 1,000 ms');
});

test('Maj+arrows without any edge: the cursor stays where it is, or not placed', async ({
  page,
}) => {
  await ouvrir(page, { captures: [capturePwm(20)] });
  await capturer(page);
  const repere = page.getByRole('slider', { name: TEXTES.analyseurRepere('A') });
  await repere.press('Shift+ArrowRight');
  await expect(repere).toHaveAttribute('aria-valuetext', TEXTES.analyseurRepereAbsent);
  await repere.press('Home');
  await repere.press('Shift+ArrowRight');
  await expect(repere).toHaveText('A 0,000 ms');
  // The key is still the one of the cursor: it does not select the text of the page.
  const prise = await repere.evaluate(
    (e) =>
      !e.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
  );
  expect(prise).toBe(true);
});

test('a triggered capture shows what comes before the edge, at negative times', async ({
  page,
}) => {
  // P1 rises at the sample 1000.
  await ouvrir(page, { captures: [capturePwm(10000, 1000)] });
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption({
    label: TEXTES.analyseurFront('P1', 1),
  });
  await capturer(page);
  await expect(graduation(page)).toContainText('\u221210 ms');
  await expect(graduation(page)).toContainText('90 ms');
  const repere = page.getByRole('slider', { name: TEXTES.analyseurRepere('A') });
  await repere.focus();
  await page.keyboard.press('Home');
  await expect(repere).toHaveText('A \u221210,000 ms');
  await expect(page.getByText(TEXTES.analyseurDepart('P1', 1))).toBeVisible();
});

test('a triggered capture tells the edge at 0 ms, another one does not', async ({ page }) => {
  await ouvrir(page);
  const depart = page.getByText(TEXTES.analyseurDepart('P1', 1));
  await capturer(page);
  await expect(depart).toHaveCount(0);
  await reglages(page).click();
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption('P1:1');
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(depart).toBeVisible();
  // The settings changed afterwards do not change what was captured.
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption('');
  await expect(depart).toBeVisible();
});

test('Annuler la capture stops it; the capture before is told as such until the next', async ({
  page,
}) => {
  // Long enough to be cancelled, short enough for the 5 s of an expect on a busy machine.
  await ouvrir(page, { dureeCapture: 2000 });
  const annuler = bouton(page, TEXTES.analyseurAnnuler);
  const ancienne = page.getByText(TEXTES.analyseurAncienne);
  await expect(annuler).toHaveCount(0);
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(annuler).toBeEnabled();
  await annuler.click();
  await expect(annuler).toHaveCount(0);
  await expect(page.getByRole('heading', { name: TEXTES.analyseurVideTitre })).toBeVisible();

  await capturer(page);
  await expect(ancienne).toHaveCount(0);
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(ancienne).toBeVisible();
  await annuler.click();
  await expect(annuler).toHaveCount(0);
  await expect(ancienne).toBeVisible();
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(annuler).toBeVisible();
  await expect(annuler).toHaveCount(0);
  await expect(ancienne).toHaveCount(0);
});

test('the small panel of a 1100 x 800 window shows the diagrams without scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await ouvrir(page);
  await capturer(page);
  await expect(chronogramme(page, 'P1')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('slider', { name: TEXTES.analyseurRepere('A') })).toBeInViewport({
    ratio: 1,
  });
  // The settings are folded into a summary, and one click away.
  const frequence = page.getByRole('combobox', { name: TEXTES.analyseurFrequence });
  await expect(page.getByText('P1 · 100 kHz · 100 ms')).toBeVisible();
  await expect(bouton(page, TEXTES.analyseurCapturer)).toBeInViewport({ ratio: 1 });
  await expect(frequence).toBeHidden();
  await reglages(page).click();
  await expect(reglages(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(frequence).toBeVisible();
  // In a high panel too: the room goes to the diagrams.
  await reglages(page).click();
  await page.setViewportSize({ width: 1400, height: 1600 });
  await expect(reglages(page)).toBeVisible();
  await expect(frequence).toBeHidden();
  await expect(page.getByText(TEXTES.analyseurTensionBreve)).toBeVisible();
});

for (const width of [1280, 1000, 700]) {
  test(`${width} px: the warning, the settings and Capturer in view without scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await ouvrir(page);
    const vues = [
      page.getByText(TEXTES.analyseurTension),
      cases(page).last(),
      page.getByRole('combobox', { name: TEXTES.analyseurFrequence }),
      page.getByLabel(TEXTES.analyseurDeclenchement),
      bouton(page, TEXTES.analyseurCapturer),
    ];
    for (const vue of vues) await expect(vue).toBeInViewport({ ratio: 1 });
    // After a capture, the tools hold on the row of the tabs, on one line.
    await capturer(page);
    const { y, height } = await page.locator('.barre-bas').boundingBox();
    for (const outil of [
      onglet(page, TEXTES.ongletConsole),
      reglages(page),
      bouton(page, TEXTES.analyseurCapturer),
      bouton(page, TEXTES.analyseurToutVoir),
      bouton(page, TEXTES.analyseurTelecharger),
    ]) {
      await expect(outil).toBeInViewport({ ratio: 1 });
      const b = await outil.boundingBox();
      expect(b.y).toBeGreaterThanOrEqual(y);
      expect(b.y + b.height).toBeLessThanOrEqual(y + height);
    }
  });
}

test('placing the cursors selects no text around, even with a double click or Maj', async ({
  page,
}) => {
  await ouvrir(page);
  await capturer(page);
  const selection = () => page.evaluate(() => window.getSelection().toString());
  const trace = page.locator('.analyseur-svg').first();
  await trace.dblclick({ position: { x: 200, y: 20 } });
  await expect(page.getByText(/^A = [01]$/).first()).toBeVisible();
  expect(await selection()).toBe('');
  await trace.click({ position: { x: 300, y: 20 }, modifiers: ['Shift'] });
  expect(await selection()).toBe('');
});

test('a 1-sample short pulse at 1 MHz places 0 ms on the actual edge in the CSV', async ({
  page,
}) => {
  // Samples: [0, 1, 0, 0, 0, 0] with board-reported avant = 3 (already back to 0).
  const impulsion = fausseSortie({ octets: [0x10, 0x00, 0x00], n: 6, avant: 3 });
  await ouvrir(page, { captures: [impulsion] });
  await page.getByRole('combobox', { name: TEXTES.analyseurFrequence }).selectOption('1000000');
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption('P1:1');
  await capturer(page);
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    bouton(page, TEXTES.analyseurTelecharger).click(),
  ]);
  const lignes = (await readFile(await telechargement.path(), 'utf8')).trim().split('\r\n');
  expect(lignes[1]).toBe('-0,001;0');
  expect(lignes[2]).toBe('0,000;1');
});

test('a stalled or failing DMA displays a distinct DMA error message', async ({ page }) => {
  await ouvrir(page, { captures: ['LA:DMA_FIGE\r\n', 'LA:ERREUR_DMA 8\r\n'] });
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(page.locator('.messages-carte')).toContainText(TEXTES.analyseurErreurDma);
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(page.locator('.messages-carte')).toContainText(TEXTES.analyseurErreurDma);
});

test('without Shift or keyboard: selecting B places it on tap/drag and step buttons move cursors', async ({
  page,
}) => {
  await ouvrir(page, { captures: [capturePwm(200)] });
  await capturer(page);
  const repereA = page.getByRole('slider', { name: TEXTES.analyseurRepere('A') });
  const repereB = page.getByRole('slider', { name: TEXTES.analyseurRepere('B') });
  // Tap places A by default.
  await cliquer(page, 0.25);
  await expect(repereA).toHaveText('A 0,500 ms');
  // Selecting B lets a plain tap/drag place B without holding Shift.
  await repereB.click();
  await cliquer(page, 0.75);
  await expect(repereB).toHaveText('B 1,500 ms');
  // Step buttons advance/retreat cursors by one sample without a keyboard.
  await bouton(page, TEXTES.analyseurRepereSuivant('A')).click();
  await expect(repereA).toHaveText('A 0,510 ms');
  await bouton(page, TEXTES.analyseurReperePrecedent('B')).click();
  await expect(repereB).toHaveText('B 1,490 ms');
});
