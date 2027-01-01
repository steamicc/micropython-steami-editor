// Envoyer sur la carte, the files of the board, and the typing in the console,
// over the simulated board.
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { agirCarte, agirLiaison, choisirCarte } from './menuFichiers.mjs';
import { remplir, saisir } from './navigateurs.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: 'Sortie du programme' });
const pastille = (page) => page.locator('.etat-carte');
const messages = (page) => page.locator('.messages-carte');
const section = (page) => page.getByRole('region', { name: TEXTES.sectionCarte });
const ligne = (page, nom) => section(page).getByRole('listitem').filter({ hasText: nom });
const saisie = (page) => page.getByRole('textbox', { name: TEXTES.saisieEtiquette });
const question = (page) => page.getByRole('dialog', { name: TEXTES.confirmerEnvoiTitre });

const journal = (page) => page.evaluate(() => window.__carte.journal);
const flash = (page) => page.evaluate(() => window.__carte.fichiers());
const debrancher = (page) => page.evaluate(() => window.__carte.debrancher());
const rebrancher = (page) => page.evaluate(() => window.__carte.rebrancher());

async function ouvrir(page, options) {
  await installerFausseCarte(page, options);
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await choisirCarte(page);
}

async function ecrire(page, code) {
  await remplir(page, code);
}

async function ajouter(page, nom, code) {
  await bouton(page, TEXTES.ajouterFichier).click();
  await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), nom);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: nom })).toHaveAttribute('aria-selected', 'true');
  await ecrire(page, code);
}

async function projetDeDeux(page, principal = "print('depuis la carte °')") {
  await ecrire(page, principal);
  await ajouter(page, 'capteurs.py', "NOM = 'é'");
}

const envoyer = (page) => bouton(page, TEXTES.envoyer).click();

// A board must never get a command while a program runs, or the reverse.
test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  expect((await page.evaluate(() => window.__carte?.journal.melanges)) ?? []).toEqual([]);
});

test.describe('Envoyer', () => {
  test('the project goes to the board, which restarts on it; its files stay', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'donnees.csv': '1;2' } });
    await projetDeDeux(page);
    await envoyer(page);
    await expect(messages(page)).toContainText('Programme terminé.');
    await expect(sortie(page)).toHaveText('depuis la carte °\n', { useInnerText: false });
    expect(await flash(page)).toEqual({
      'donnees.csv': '1;2',
      'capteurs.py': "NOM = 'é'",
      'main.py': "print('depuis la carte °')",
    });
    expect((await journal(page)).ecritures).toEqual(['capteurs.py', 'main.py']);
    expect((await journal(page)).demarrages).toBe(1);
    await expect(section(page).getByRole('listitem')).toHaveCount(3);
    await expect(bouton(page, TEXTES.envoyer)).toBeFocused();
  });

  test('the program sent is followed, and Arrêter stops it', async ({ page }) => {
    await ouvrir(page);
    await ecrire(page, "while True: print('tour')");
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.envoiTermine);
    await expect(pastille(page)).toHaveText('Programme en cours');
    const lignes = async () => (await sortie(page).textContent()).split('\n').length;
    await expect.poll(lignes).toBeGreaterThan(10);
    // Its files are out of reach meanwhile, and the list may be out of date.
    await expect(bouton(page, TEXTES.carteActualiser)).toBeDisabled();
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText('Programme arrêté.');
    await expect(pastille(page)).toHaveText('Carte connectée');
    // Then Essayer works again.
    await ecrire(page, "print('essai')");
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toHaveText('essai\n', { useInnerText: false });
  });

  test('an error of the program sent is shown as one, without the banner', async ({ page }) => {
    await ouvrir(page);
    await ecrire(page, "print('avant'); 1/0");
    await envoyer(page);
    await expect(messages(page)).toContainText('arrêté sur une erreur');
    await expect(page.locator('.console-erreur')).toContainText('ZeroDivisionError');
    await expect(sortie(page)).not.toContainText('help()');
    expect((await sortie(page).textContent()).match(/Traceback/g)).toHaveLength(1);
  });

  test('other files replaced: named, downloaded first, then replaced', async ({ page }) => {
    await ouvrir(page, {
      fichiers: { 'main.py': 'ancien °', 'Capteurs.py': 'ANCIEN', 'pins.py': 'P' },
    });
    await projetDeDeux(page);
    await envoyer(page);
    await expect(question(page)).toContainText('Capteurs.py, main.py');
    await expect(question(page)).not.toContainText('pins.py');
    await expect(bouton(question(page), TEXTES.annuler)).toBeFocused();
    await bouton(question(page), TEXTES.annuler).click();
    await expect(messages(page)).toContainText(TEXTES.envoiAnnule);
    await expect(bouton(page, TEXTES.envoyer)).toBeFocused();
    expect((await journal(page)).ecritures).toEqual([]);

    await envoyer(page);
    const telechargement = page.waitForEvent('download');
    await bouton(question(page), TEXTES.confirmerEnvoiTelecharger).click();
    const archive = unzipSync(await readFile(await (await telechargement).path()));
    expect(
      Object.fromEntries(Object.entries(archive).map(([n, o]) => [n, new TextDecoder().decode(o)])),
    ).toEqual({ 'Capteurs.py': 'ANCIEN', 'main.py': 'ancien °' });
    await bouton(question(page), TEXTES.confirmerEnvoiRemplacer).click();
    await expect(messages(page)).toContainText('Programme terminé.');
    expect(Object.keys(await flash(page))).toEqual(['pins.py', 'capteurs.py', 'main.py']);
  });

  test('sent again after a change, even after a reload: no question', async ({ page }) => {
    // The simulated board comes back to these files with the page.
    await ouvrir(page, { fichiers: { 'main.py': "print('un')" } });
    await ecrire(page, "print('un')");
    await envoyer(page);
    await expect(messages(page)).toContainText('Programme terminé.');
    await page.reload();
    await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
    await ecrire(page, "print('deux')");
    await envoyer(page);
    await expect(sortie(page)).toContainText('deux');
    expect((await flash(page))['main.py']).toBe("print('deux')");
    // What was sent is kept out of the project.
    const cles = await page.evaluate(() => Object.keys(localStorage));
    expect(cles).toContain('steami-editeur.envois.v1');
  });

  test('sent again: only the files that changed are written, the board restarts', async ({
    page,
  }) => {
    await ouvrir(page, { dureeEcriture: 300 });
    await projetDeDeux(page);
    await envoyer(page);
    await expect(messages(page)).toContainText('Programme terminé.');
    expect((await journal(page)).ecritures).toEqual(['capteurs.py', 'main.py']);

    // Unchanged: nothing is written, the program runs again, and it is said.
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.envoiDejaSurCarte);
    await expect.poll(async () => (await journal(page)).demarrages).toBe(2);
    await expect(messages(page)).toContainText('Programme terminé.');
    expect((await journal(page)).ecritures).toEqual(['capteurs.py', 'main.py']);
    await expect(sortie(page)).toContainText('depuis la carte °');

    // One file changed: only that one, counted alone.
    await page.getByRole('tab', { name: 'capteurs.py' }).click();
    await ecrire(page, "NOM = 'è'");
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.envoiEnCours('capteurs.py', 1, 1));
    await expect.poll(async () => (await journal(page)).demarrages).toBe(3);
    await expect(messages(page)).toContainText('Programme terminé.');
    await expect(messages(page)).not.toContainText(TEXTES.envoiDejaSurCarte);
    expect((await journal(page)).ecritures).toEqual(['capteurs.py', 'main.py', 'capteurs.py']);
    expect((await flash(page))['capteurs.py']).toBe("NOM = 'è'");
  });

  test('Arrêter during the send: the file ends, main.py is not written', async ({ page }) => {
    await ouvrir(page, { dureeEcriture: 800, fichiers: { 'main.py': 'ancien' } });
    await projetDeDeux(page);
    await envoyer(page);
    await bouton(question(page), TEXTES.confirmerEnvoiRemplacer).click();
    await expect(messages(page)).toContainText(TEXTES.envoiEnCours('capteurs.py', 1, 2));
    await expect(bouton(page, 'Essayer')).toBeDisabled();
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText(
      'Envoi arrêté. Fichiers envoyés : capteurs.py. Non envoyés : main.py.',
    );
    expect(await flash(page)).toEqual({ 'main.py': 'ancien', 'capteurs.py': "NOM = 'é'" });
    expect((await journal(page)).demarrages).toBe(0);
    await expect(bouton(page, TEXTES.envoyer)).toBeEnabled();
  });

  test('a full board: said, nothing half written, and the next send works', async ({ page }) => {
    await ouvrir(page, { placeFlash: 40, fichiers: { 'gros.txt': 'x'.repeat(30) } });
    await projetDeDeux(page);
    await envoyer(page);
    await expect(messages(page)).toContainText('La mémoire de la carte est pleine');
    expect(Object.keys(await flash(page))).not.toContain('main.py');
    expect(Object.keys(await flash(page)).join()).not.toContain('steami');
    await agirCarte(page, 'supprimer', 'gros.txt');
    await bouton(page.getByRole('dialog'), TEXTES.supprimer).click();
    await expect(messages(page)).toContainText(TEXTES.carteSupprime('gros.txt'));
    await envoyer(page);
    await expect(sortie(page)).toContainText('depuis la carte');
  });

  test('unplugged during the send: what was sent is told, and it can start again', async ({
    page,
  }) => {
    await ouvrir(page, { dureeEcriture: 500 });
    await projetDeDeux(page);
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.envoiEnCours('main.py', 2, 2));
    await debrancher(page);
    await expect(messages(page)).toContainText('Fichiers envoyés : capteurs.py.');
    // Cut during its copy: the board may have the old version or the new one.
    await expect(messages(page)).toContainText('main.py était en cours de copie');
    await expect(messages(page)).toContainText('« Lire les fichiers »');
    await expect(pastille(page)).toHaveText('Carte non connectée');
    await expect(section(page).getByRole('listitem')).toHaveCount(0);
    expect(await flash(page)).not.toHaveProperty(['main.py']);
    await rebrancher(page);
    await envoyer(page);
    await expect(sortie(page)).toContainText('depuis la carte');
  });

  test('unplugged during send: reconnecting the same board offers « Reprendre l’envoi »', async ({
    page,
  }) => {
    await ouvrir(page, { dureeEcriture: 500, numeroSerie: 'CARTE-1' });
    await projetDeDeux(page);
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.envoiEnCours('main.py', 2, 2));
    await debrancher(page);
    await expect(bouton(page, TEXTES.reprendreEnvoi)).toHaveCount(0);

    // A different board must not trigger resume.
    await page.evaluate(() => window.__carte.changer({ numeroSerie: 'CARTE-2' }));
    await rebrancher(page);
    await agirLiaison(page, 'connecter');
    await expect(pastille(page)).toHaveText('Carte connectée');
    await expect(bouton(page, TEXTES.reprendreEnvoi)).toHaveCount(0);

    // Reconnecting the original board offers « Reprendre l’envoi » with the file details.
    await debrancher(page);
    await page.evaluate(() => window.__carte.changer({ numeroSerie: 'CARTE-1' }));
    await rebrancher(page);
    await agirLiaison(page, 'connecter');
    await expect(pastille(page)).toHaveText('Carte connectée');
    await expect(messages(page)).toContainText('capteurs.py');
    await expect(messages(page)).toContainText('main.py');
    await bouton(page, TEXTES.reprendreEnvoi).click();
    await expect(sortie(page)).toContainText('depuis la carte');
    await expect(bouton(page, TEXTES.reprendreEnvoi)).toHaveCount(0);
  });

  test('an older MicroPython: installed, then the project is sent', async ({ page }) => {
    await ouvrir(page, { version: 'v0.1.0', fichiers: { 'main.py': 'ancien' } });
    await ecrire(page, "print('neuf')");
    await envoyer(page);
    const installation = page.getByRole('dialog', { name: 'Installer MicroPython' });
    await expect(installation).toContainText('plus ancien que celui de l’éditeur');
    await installation.getByRole('button', { name: /^Installer MicroPython/ }).click();
    await expect(sortie(page)).toContainText('neuf');
    expect((await journal(page)).flashs).toHaveLength(1);
    expect(await flash(page)).toEqual({ 'main.py': "print('neuf')" });
  });

  test('an older MicroPython, « Continuer sans mettre à jour »: sent as it is', async ({
    page,
  }) => {
    await ouvrir(page, { version: 'v0.1.0', fichiers: { 'main.py': 'ancien' } });
    await ecrire(page, "print('neuf')");
    await envoyer(page);
    const installation = page.getByRole('dialog', { name: TEXTES.installationTitre });
    await bouton(installation, TEXTES.continuerSansMiseAJour).click();
    // Nothing was erased: the main.py of the board is still there to replace.
    await bouton(question(page), TEXTES.confirmerEnvoiRemplacer).click();
    await expect(sortie(page)).toContainText('neuf');
    await expect(messages(page)).toContainText(TEXTES.firmwareAncienBref);
    expect((await journal(page)).flashs).toEqual([]);
    expect(await flash(page)).toEqual({ 'main.py': "print('neuf')" });
  });

  test('unplugged once the program runs: it is on the board, not an error', async ({ page }) => {
    await ouvrir(page);
    await ecrire(page, "while True: print('tour')");
    await envoyer(page);
    await expect(sortie(page)).toContainText('tour');
    await debrancher(page);
    await expect(messages(page)).toHaveText(TEXTES.envoiDeconnecte);
  });

  test('an empty main.py: the program of the board stays, and it is said', async ({ page }) => {
    await ouvrir(page, {
      fichiers: { 'main.py': "print('à lui')", 'capteurs.py': 'ancien' },
    });
    await projetDeDeux(page, '');
    await envoyer(page);
    await expect(question(page)).toContainText('capteurs.py');
    await expect(question(page)).not.toContainText('main.py');
    await bouton(question(page), TEXTES.confirmerEnvoiRemplacer).click();
    await expect(sortie(page)).toHaveText('à lui\n', { useInnerText: false });
    await expect(messages(page)).toContainText('Programme terminé.');
    await expect(messages(page)).toContainText(TEXTES.envoiPrincipalConserve);
    expect(await flash(page)).toEqual({
      'main.py': "print('à lui')",
      'capteurs.py': "NOM = 'é'",
    });
  });

  test('cut between two renames: the program left is asked about, not lost', async ({ page }) => {
    await ouvrir(page, {
      fichiers: { 'main.py.steami-bak': 'ancien', 'main.py.steami-tmp': 'x', 'b.py': 'b' },
    });
    await envoyer(page);
    await expect(question(page)).toContainText('main.py');
    await bouton(question(page), TEXTES.annuler).click();
    await expect(messages(page)).toContainText(TEXTES.envoiAnnule);
    expect(await flash(page)).toEqual({ 'main.py': 'ancien', 'b.py': 'b' });
  });

  test('an error message on several lines is an error', async ({ page }) => {
    await ouvrir(page);
    await ecrire(page, "print('avant'); raise ValueError('un\\ndeux')");
    await envoyer(page);
    await expect(messages(page)).toContainText('arrêté sur une erreur');
    await expect(page.locator('.console-erreur')).toContainText(/ValueError: un\s+deux/);
  });

  test('the old list is not shown as the current one during the send', async ({ page }) => {
    await ouvrir(page, { dureeEcriture: 1500, fichiers: { 'a.py': 'a' } });
    await bouton(section(page), TEXTES.carteLire).click();
    await expect(section(page).getByRole('listitem')).toHaveCount(1);
    await envoyer(page);
    await expect(messages(page)).toContainText('Envoi de main.py');
    await expect(section(page)).toContainText(TEXTES.carteEchange);
    await expect(section(page)).not.toContainText(TEXTES.cartePerimee);
  });

  test('Arrêter at once after the restart: the board does not listen yet', async ({ page }) => {
    await ouvrir(page, { dureeDemarrage: 700 });
    await ecrire(page, "while True: print('tour')");
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.envoiTermine);
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText('Programme arrêté.', { timeout: 10_000 });
    await expect(pastille(page)).toHaveText('Carte connectée');
  });

  test('closing the tab during the send asks first', async ({ page }) => {
    await ouvrir(page, { dureeEcriture: 3000 });
    await envoyer(page);
    await expect(messages(page)).toContainText('Envoi de main.py');
    const demande = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    const dialogue = await demande;
    expect(dialogue.type()).toBe('beforeunload');
    await dialogue.dismiss();
    await expect(messages(page)).toContainText('Programme terminé.', { timeout: 10_000 });
    expect(await flash(page)).toHaveProperty(['main.py']);
  });
});

test.describe('the files of the board', () => {
  const FICHIERS = {
    'main.py': "print('°')",
    'donnees.csv': 'x'.repeat(1234),
    'jacdac.mpy': 'M\x06',
    'mes notes.txt': 'n',
    'main.py.steami-tmp': 'reste',
  };

  async function lire(page) {
    await bouton(section(page), TEXTES.carteLire).click();
    // A board that has just started misses the first Ctrl-C, and is reset.
    await expect(section(page).getByRole('listitem').first()).toBeVisible({ timeout: 15_000 });
  }

  test('the list: names and sizes, without the working files', async ({ page }) => {
    await ouvrir(page, { fichiers: FICHIERS, dossiers: ['lib'] });
    await expect(section(page)).toContainText(TEXTES.carteNonLue);
    await lire(page);
    await expect(section(page).getByRole('listitem')).toHaveCount(5);
    await expect(ligne(page, 'donnees.csv')).toContainText('1,2 ko');
    await expect(ligne(page, 'main.py')).toContainText('11 o');
    await expect(section(page)).not.toContainText('steami-tmp');
    // A binary file can be downloaded, not opened; an odd name is only shown.
    await expect(bouton(page, TEXTES.carteNom.ouvrir('jacdac.mpy'))).toBeDisabled();
    await expect(bouton(page, TEXTES.carteNom.actions('jacdac.mpy'))).toBeEnabled();
    await expect(ligne(page, 'mes notes.txt').getByRole('button')).toHaveCount(0);
    await expect(ligne(page, 'lib').getByRole('button')).toHaveCount(0);
    await expect(bouton(page, TEXTES.carteActualiser)).toBeFocused();

    // It stays when the panel is hidden then shown.
    await page.keyboard.press('Control+b');
    await expect(section(page)).toHaveCount(0);
    await page.keyboard.press('Control+b');
    await expect(section(page).getByRole('listitem')).toHaveCount(5);
  });

  test('a file put back after a send cut short is named, once', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'essai.py.steami-bak': 'x = 1' } });
    await bouton(page, TEXTES.carteLire).click();
    await expect(messages(page)).toContainText(
      'essai.py a été remis en place après un envoi interrompu.',
    );
    await expect(ligne(page, 'essai.py')).toHaveCount(1);
    await bouton(page, TEXTES.carteActualiser).click();
    await expect(messages(page)).not.toContainText('remis en place');
  });

  test('reading the list stops the program of the board, not the console', async ({ page }) => {
    await ouvrir(page, { autonome: true, fichiers: { 'main.py': "while True: print('x')" } });
    await agirLiaison(page, 'connecter');
    await expect(pastille(page)).toHaveText('Carte connectée');
    await lire(page);
    await expect(section(page).getByRole('listitem')).toHaveCount(1);
    await expect(sortie(page)).not.toContainText('raw REPL');
  });

  test('not while a program or a line runs: the text says what to do first', async ({ page }) => {
    await ouvrir(page);
    await ecrire(page, "while True: print('tour')");
    await expect(section(page)).toContainText(TEXTES.carteNonLue);
    const lire = bouton(page, TEXTES.carteLire);
    const boucler = async () => {
      await saisie(page).fill('while True: pass');
      await saisie(page).press('Enter');
      await expect(page.locator('.saisie-invite')).toHaveText('...');
      await saisie(page).press('Enter');
    };
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toContainText('tour');
    await expect(lire).toBeDisabled();
    await expect(section(page)).not.toContainText(TEXTES.carteNonLue);
    await expect(section(page)).toContainText(TEXTES.carteProgramme);
    await expect(lire).toHaveAccessibleDescription(TEXTES.carteProgramme);
    await bouton(page, 'Arrêter').click();
    await expect(section(page)).toContainText(TEXTES.carteNonLue);

    await boucler();
    await expect(section(page)).toContainText(TEXTES.carteCommande);
    await expect(lire).toBeDisabled();
    await bouton(page, 'Ctrl-C').click();
    await expect(section(page)).toContainText(TEXTES.carteNonLue);
    await lire.click();
    await expect(section(page)).toContainText(TEXTES.carteVide);
    // With a list too.
    await boucler();
    await expect(section(page)).toContainText(TEXTES.carteCommande);
    await expect(section(page)).not.toContainText(TEXTES.cartePerimee);
    await bouton(page, 'Ctrl-C').click();
    await expect(section(page)).toContainText(TEXTES.cartePerimee);
  });

  test('Ouvrir: a new project, the current one unchanged', async ({ page }) => {
    await ouvrir(page, { fichiers: FICHIERS });
    await ecrire(page, "print('à moi')");
    await lire(page);
    await bouton(page, TEXTES.carteNom.ouvrir('main.py')).click();
    await expect(bouton(page, 'main.py (carte)')).toBeVisible();
    await expect(page.locator('.cm-content')).toHaveText("print('°')");
    await bouton(page, TEXTES.carteNom.ouvrir('donnees.csv')).click();
    await expect(page.getByRole('tab', { name: 'donnees.csv' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Control+b');
    await expect(section(page)).toHaveCount(0); // the focus was not lost
    await bouton(page, 'Ouvrir').click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Sans titre/ })
      .click();
    await expect(page.locator('.cm-content')).toHaveText("print('à moi')");
  });

  test('Télécharger one file, then all of them', async ({ page }) => {
    await ouvrir(page, { fichiers: FICHIERS });
    await lire(page);
    let telechargement = page.waitForEvent('download');
    await agirCarte(page, 'telecharger', 'main.py');
    let fichier = await telechargement;
    expect(fichier.suggestedFilename()).toBe('main.py');
    expect(await readFile(await fichier.path(), 'utf8')).toBe("print('°')");
    telechargement = page.waitForEvent('download');
    await bouton(page, TEXTES.carteTelechargerTout).click();
    fichier = await telechargement;
    const archive = unzipSync(await readFile(await fichier.path()));
    expect(Object.keys(archive)).toEqual(['donnees.csv', 'jacdac.mpy', 'main.py']);
    await expect(page.locator('.avis')).toContainText('Non copiés : mes notes.txt.');
  });

  test('recursive backup including lib/ and subfolders, then verifiable restore after erase', async ({
    page,
  }) => {
    await ouvrir(page, {
      fichiers: {
        'main.py': "print('°')",
        'donnees/releves.csv': '1;2',
        'lib/perso.py': 'X = 42',
      },
    });
    await lire(page);
    const [telechargement] = await Promise.all([
      page.waitForEvent('download'),
      bouton(page, TEXTES.carteTelechargerTout).click(),
    ]);
    const octetsZip = await readFile(await telechargement.path());
    const archive = unzipSync(octetsZip);
    expect(Object.keys(archive).sort()).toEqual(['donnees/releves.csv', 'lib/perso.py', 'main.py']);

    // Erase the board, refresh the empty list, then restore the backup zip.
    await ouvrir(page, { fichiers: {} });
    await bouton(section(page), TEXTES.carteLire).click();
    await expect(section(page)).toContainText(TEXTES.carteVide);
    await section(page)
      .locator('input[type=file]')
      .setInputFiles({ name: 'copie-carte.zip', mimeType: 'application/zip', buffer: octetsZip });
    const dialogue = page.getByRole('dialog', { name: TEXTES.carteRestaurationTitre });
    await expect(dialogue).toContainText('3 fichiers');
    await bouton(dialogue, TEXTES.carteRestaurationBouton).click();
    await expect(messages(page)).toContainText(TEXTES.carteRestauree(3));
    expect(await flash(page)).toEqual({
      'donnees/releves.csv': '1;2',
      'lib/perso.py': 'X = 42',
      'main.py': "print('°')",
    });
  });

  test('switching board while reading a restore zip never writes onto the second board', async ({
    page,
  }) => {
    await ouvrir(page, { fichiers: { 'main.py': "print('un')" }, numeroSerie: 'CARTE-1' });
    await lire(page);
    const [telechargement] = await Promise.all([
      page.waitForEvent('download'),
      bouton(page, TEXTES.carteTelechargerTout).click(),
    ]);
    const octetsZip = await readFile(await telechargement.path());

    // Suspend File.prototype.arrayBuffer while the backup zip is chosen on CARTE-1.
    await page.evaluate(() => {
      const original = File.prototype.arrayBuffer;
      window.__lectureSuspendue = new Promise((resolve) => {
        window.__reprendreLecture = resolve;
      });
      File.prototype.arrayBuffer = async function () {
        await window.__lectureSuspendue;
        return original.call(this);
      };
    });

    await section(page)
      .locator('input[type=file]')
      .setInputFiles({ name: 'copie-carte.zip', mimeType: 'application/zip', buffer: octetsZip });

    // Swap to CARTE-2 before the zip read completes.
    await debrancher(page);
    await page.evaluate(() => window.__carte.changer({ numeroSerie: 'CARTE-2', fichiers: {} }));
    await rebrancher(page);
    await agirLiaison(page, 'connecter');
    await expect(pastille(page)).toHaveText('Carte connectée');

    // Resume reading the zip: confirmation must not open and CARTE-2 must stay untouched.
    await page.evaluate(() => window.__reprendreLecture());
    await expect(page.getByRole('alert')).toContainText(TEXTES.actionPerdue);
    await expect(page.getByRole('dialog', { name: TEXTES.carteRestaurationTitre })).toHaveCount(0);
    expect((await journal(page)).ecritures).toEqual([]);
  });

  test('Supprimer asks, then the list and the focus follow', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'a.py': 'a', 'b.py': 'b' } });
    await lire(page);
    await agirCarte(page, 'supprimer', 'a.py');
    const dialogue = page.getByRole('dialog', { name: TEXTES.carteConfirmerTitre });
    await bouton(dialogue, TEXTES.annuler).click();
    await expect(bouton(page, TEXTES.carteNom.actions('a.py'))).toBeFocused();
    expect(Object.keys(await flash(page))).toEqual(['a.py', 'b.py']);
    await agirCarte(page, 'supprimer', 'a.py');
    await bouton(dialogue, TEXTES.supprimer).click();
    await expect(messages(page)).toContainText(TEXTES.carteSupprime('a.py'));
    await expect(section(page).getByRole('listitem')).toHaveCount(1);
    expect(Object.keys(await flash(page))).toEqual(['b.py']);
    await expect(section(page).getByRole('heading')).toBeFocused();
  });

  test('the question of Supprimer goes with the board, and does not come back', async ({
    page,
  }) => {
    await ouvrir(page, { fichiers: { 'main.py': 'a' } });
    await lire(page);
    await agirCarte(page, 'supprimer', 'main.py');
    const dialogue = page.getByRole('dialog', { name: TEXTES.carteConfirmerTitre });
    await expect(dialogue).toBeVisible();
    await debrancher(page);
    await expect(dialogue).toHaveCount(0);
    await expect(section(page).getByRole('heading')).toBeFocused();
    await rebrancher(page); // it could be the board of somebody else
    await lire(page);
    await expect(dialogue).toHaveCount(0);
    expect(Object.keys(await flash(page))).toEqual(['main.py']);
  });

  test('the menu of a file goes with the board, the focus stays in', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'a.py': 'a' } });
    await lire(page);
    await bouton(page, TEXTES.carteNom.actions('a.py')).click();
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await debrancher(page);
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await expect(section(page).getByRole('heading')).toBeFocused();
  });

  test('the list is marked as old once a program has run', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'a.py': 'a' } });
    await lire(page);
    await expect(section(page)).not.toContainText(TEXTES.cartePerimee);
    await ecrire(page, "print('x')");
    await bouton(page, 'Essayer').click();
    await expect(messages(page)).toContainText('Programme terminé.');
    await expect(section(page)).toContainText(TEXTES.cartePerimee);
    await bouton(page, TEXTES.carteActualiser).click();
    await expect(section(page)).not.toContainText(TEXTES.cartePerimee);
  });

  test('unplugged during a read: said, the list goes, the focus stays in', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'a.py': 'a' }, dureeLecture: 2000 });
    await lire(page);
    await agirCarte(page, 'telecharger', 'a.py');
    await expect(messages(page)).toContainText('Lecture de a.py');
    await expect(bouton(page, TEXTES.envoyer)).toBeDisabled();
    await expect(bouton(page, TEXTES.carteNom.actions('a.py'))).toBeDisabled();
    await debrancher(page);
    await expect(messages(page)).toContainText('déconnectée');
    await expect(section(page).getByRole('listitem')).toHaveCount(0);
    await expect(section(page).getByRole('heading')).toBeFocused();
    await rebrancher(page);
    await lire(page);
    await expect(section(page).getByRole('listitem')).toHaveCount(1);
  });

  test('a board without MicroPython: said, nothing is offered to be erased', async ({ page }) => {
    test.slow(); // the sequence waits for a board that never answers
    await ouvrir(page, { muette: true });
    await bouton(section(page), TEXTES.carteLire).click();
    await expect(messages(page)).toContainText(TEXTES.carteSansReponse, { timeout: 20_000 });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

// The program ends, and the board runs it again, for ever.
test.describe('a main.py that ends with sys.exit()', () => {
  const BOUCLE = "import sys\nprint('tour')\nsys.exit()";
  const lire = (page) =>
    section(page)
      .getByRole('button', { name: /^(Lire les fichiers|Actualiser)$/ })
      .click();

  test('sent: said, then the board is taken back to send another one', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'notes.txt': 'n' } });
    await ecrire(page, BOUCLE);
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.boucle);
    await expect(messages(page)).not.toContainText(TEXTES.envoiTermine);
    await expect(pastille(page)).toHaveText('Carte connectée');
    expect((await journal(page)).resets).toBe(0);
    await ecrire(page, "print('bien')");
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.repriseEnCours);
    await expect(messages(page)).toContainText('Programme terminé.', { timeout: 30_000 });
    await expect(sortie(page)).toHaveText('bien\n', { useInnerText: false });
    await expect(messages(page)).not.toContainText(TEXTES.boucle);
    expect(await flash(page)).toEqual({ 'notes.txt': 'n', 'main.py': "print('bien')" });
  });

  test('a board already in a loop: Essayer connects, then runs', async ({ page }) => {
    await ouvrir(page, { autonome: true, fichiers: { 'main.py': BOUCLE } });
    await ecrire(page, "print('essai')");
    await bouton(page, 'Essayer').click();
    await expect(messages(page)).toContainText('Programme terminé.', { timeout: 30_000 });
    await expect(sortie(page)).toHaveText('essai\n', { useInnerText: false });
    expect(await flash(page)).toEqual({ 'main.py': BOUCLE });
    expect((await journal(page)).flashs).toEqual([]);
  });

  test('told as soon as the board is connected; its files can be read', async ({ page }) => {
    await ouvrir(page, { autonome: true, fichiers: { 'main.py': BOUCLE } });
    await agirLiaison(page, 'connecter');
    await expect(messages(page)).toContainText(TEXTES.boucle);
    await lire(page);
    await expect(ligne(page, 'main.py')).toBeVisible({ timeout: 30_000 });
    await expect(messages(page)).not.toContainText(TEXTES.boucle);
  });

  test('Ctrl-D starts the loop, Arrêter ends it, then the console answers', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'main.py': BOUCLE } });
    await agirLiaison(page, 'connecter');
    await bouton(page, 'Ctrl-D').click();
    await expect(messages(page)).toContainText(TEXTES.boucle);
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText('Programme arrêté.', { timeout: 30_000 });
    await expect(messages(page)).not.toContainText(TEXTES.boucle);
    await saisie(page).fill('1+1');
    await saisie(page).press('Enter');
    await expect(sortie(page)).toContainText('2\n', { useInnerText: false });
    // No Ctrl-C is left for the console: one prompt before the line, one after.
    expect((await sortie(page).textContent()).split('>>> 1+1')[1]).toBe('\n2\n>>> ');
  });

  test('the console takes the board back too', async ({ page }) => {
    await ouvrir(page, { autonome: true, fichiers: { 'main.py': BOUCLE } });
    await agirLiaison(page, 'connecter');
    await expect(messages(page)).toContainText(TEXTES.boucle);
    await saisie(page).fill('2+3');
    await saisie(page).press('Enter');
    await expect(sortie(page)).toContainText('>>> 2+3\n5\n', {
      useInnerText: false,
      timeout: 30_000,
    });
  });

  test('Arrêter cancels the attempt, and nothing more leaves', async ({ page }) => {
    await ouvrir(page, { autonome: true, dureeBoucle: 0, fichiers: { 'main.py': BOUCLE } });
    await agirLiaison(page, 'connecter');
    await expect(messages(page)).toContainText(TEXTES.boucle);
    for (const commencer of [() => lire(page), () => bouton(page, 'Arrêter').click()]) {
      await commencer();
      await expect(messages(page)).toContainText(TEXTES.repriseEnCours);
      await expect.poll(async () => (await journal(page)).resets).toBeGreaterThan(0);
      await bouton(page, 'Arrêter').click();
      await expect(messages(page)).not.toContainText(TEXTES.repriseEnCours);
      await expect(messages(page)).toContainText('boucle');
      await expect(messages(page)).not.toContainText('Reset');
      const { resets } = await journal(page);
      await page.waitForTimeout(1000);
      expect((await journal(page)).resets).toBe(resets);
      await page.evaluate(() => {
        window.__carte.journal.resets = 0;
      });
    }
  });

  test('a hidden tab: the attempt waits, then goes on', async ({ page }) => {
    await ouvrir(page, { autonome: true, dureeBoucle: 0, fichiers: { 'main.py': BOUCLE } });
    await agirLiaison(page, 'connecter');
    await expect(messages(page)).toContainText(TEXTES.boucle);
    const cacher = (oui) =>
      page.evaluate((hidden) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      }, oui);
    await cacher(true);
    await lire(page);
    await expect(messages(page)).toContainText(TEXTES.repriseSuspendue);
    await page.waitForTimeout(1500);
    expect((await journal(page)).resets).toBe(0);
    await cacher(false);
    await expect(messages(page)).toContainText(TEXTES.repriseEnCours);
    await expect.poll(async () => (await journal(page)).resets).toBeGreaterThan(0);
    await cacher(true);
    await expect(messages(page)).toContainText(TEXTES.repriseSuspendue);
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).not.toContainText(TEXTES.repriseSuspendue);
  });

  test('an old DAPLink: said at once, and the console can try again', async ({ page }) => {
    await ouvrir(page, {
      autonome: true,
      daplinkAncien: true,
      dureeBoucle: 0,
      fichiers: { 'main.py': BOUCLE },
    });
    await agirLiaison(page, 'connecter');
    await expect(messages(page)).toContainText(TEXTES.boucle);
    for (let i = 0; i < 2; i++) {
      await saisie(page).fill('1+1');
      await saisie(page).press('Enter');
      await expect(messages(page)).toContainText(TEXTES.repriseEnCours);
      await expect(messages(page)).toContainText(TEXTES.repriseDaplink);
      await expect(saisie(page)).toHaveValue('1+1');
    }
  });

  test('never taken back: try again first, the install only after that', async ({ page }) => {
    test.setTimeout(120_000); // two attempts of 30 s
    await ouvrir(page, { autonome: true, dureeBoucle: 0, fichiers: { 'main.py': BOUCLE } });
    const dialogue = page.getByRole('dialog', { name: TEXTES.installationTitre });
    await bouton(page, 'Essayer').click();
    await expect(messages(page)).toContainText(TEXTES.repriseEchec, { timeout: 45_000 });
    await expect(dialogue).toHaveCount(0);
    await expect(messages(page)).not.toContainText('Reset');
    await bouton(page, 'Essayer').click();
    await expect(dialogue).toBeVisible({ timeout: 45_000 });
    await expect(dialogue).toContainText('MicroPython est présent sur cette carte');
    await expect(dialogue).toContainText(TEXTES.effacementBoucle);
    await expect(dialogue).not.toContainText('Reset');
    expect(await flash(page)).toEqual({ 'main.py': BOUCLE });
    await dialogue.getByRole('button', { name: /^Installer/ }).click();
    await expect(messages(page)).toContainText('Programme terminé.');
    await expect(messages(page)).not.toContainText(TEXTES.boucle);
  });
});

// main.py resets the core: the board loops, and prints nothing between two turns.
test.describe('a main.py that resets the board with machine.reset()', () => {
  const BOUCLE = "import machine\nprint('tour')\nmachine.reset()";

  test('sent: the loop is told, Arrêter ends it, then the console answers', async ({ page }) => {
    await ouvrir(page, { fichiers: { 'notes.txt': 'n' } });
    await ecrire(page, BOUCLE);
    await envoyer(page);
    await expect(messages(page)).toContainText(TEXTES.boucleReset, { timeout: 15_000 });
    await expect(messages(page)).not.toContainText(TEXTES.resetDetecte);
    await expect(pastille(page)).toHaveText('Carte connectée');
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText('Programme arrêté.', { timeout: 30_000 });
    await expect(messages(page)).not.toContainText(TEXTES.boucleReset);
    await saisie(page).fill('1+1');
    await saisie(page).press('Enter');
    await expect(sortie(page)).toContainText('2\n', { useInnerText: false });
    // Its files stay; MicroPython is not installed again.
    expect(await flash(page)).toEqual({ 'notes.txt': 'n', 'main.py': BOUCLE });
    expect((await journal(page)).flashs).toEqual([]);
  });

  test('a board already in this loop: Essayer takes it back, then runs', async ({ page }) => {
    await ouvrir(page, { autonome: true, fichiers: { 'main.py': BOUCLE } });
    await ecrire(page, "print('essai')");
    await bouton(page, 'Essayer').click();
    await expect(messages(page)).toContainText('Programme terminé.', { timeout: 30_000 });
    await expect(sortie(page)).toHaveText('essai\n', { useInnerText: false });
    expect(await flash(page)).toEqual({ 'main.py': BOUCLE });
    expect((await journal(page)).flashs).toEqual([]);
  });
});

test.describe('typing in the console', () => {
  async function connecter(page, options) {
    await ouvrir(page, options);
    await expect(saisie(page)).not.toBeEditable();
    await agirLiaison(page, 'connecter');
    await expect(saisie(page)).toBeEditable();
  }

  async function taper(page, texte) {
    await saisie(page).fill(texte);
    await saisie(page).press('Enter');
    await expect(saisie(page)).not.toHaveValue(texte); // a block proposes an indentation
  }

  test('1+1 gives 2, after the output of a program', async ({ page }) => {
    await connecter(page);
    await ecrire(page, "print('essai')");
    await bouton(page, 'Essayer').click();
    await expect(messages(page)).toContainText('Programme terminé.');
    await taper(page, '1+1');
    await expect(sortie(page)).toHaveText('essai\n>>> 1+1\n2\n>>> ', { useInnerText: false });
    await expect(saisie(page)).toBeFocused();
    // Then a run starts as usual, and its console is its own.
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toHaveText('essai\n', { useInnerText: false });
  });

  test('a touch of the wheel at the end of the output does not hide the answer', async ({
    page,
  }) => {
    await connecter(page);
    await ecrire(page, "print('essai');".repeat(200));
    await bouton(page, 'Essayer').click();
    await expect(messages(page)).toContainText('Programme terminé.');
    await sortie(page).hover();
    await page.mouse.wheel(0, -2);
    await taper(page, '1+1');
    await expect(sortie(page)).toContainText('>>> 1+1\n2\n>>> ', { useInnerText: false });
  });

  test('accents reach the board, for a line or for several', async ({ page }) => {
    await connecter(page);
    await taper(page, "print('température °')");
    await expect(sortie(page)).toHaveText(">>> print('température °')\ntempérature °\n>>> ", {
      useInnerText: false,
    });
    expect((await journal(page)).commandes).toEqual(["print('température °')"]);
  });

  test('lines pasted stay lines: shown before they leave, then run together', async ({ page }) => {
    await connecter(page);
    const code = "for i in range(2):\n    print('é')\nprint('fin')";
    await saisie(page).focus();
    await page.evaluate((texte) => {
      const donnees = new DataTransfer();
      donnees.setData('text/plain', texte);
      const colle = new ClipboardEvent('paste', {
        clipboardData: donnees,
        bubbles: true,
        cancelable: true,
      });
      // A scripted paste inserts nothing by itself: what the browser would do.
      if (document.activeElement.dispatchEvent(colle)) {
        document.execCommand('insertText', false, texte);
      }
    }, code);
    await expect(saisie(page)).toHaveValue(code);
    expect((await journal(page)).commandes).toEqual([]);
    await saisie(page).press('Enter');
    await expect(saisie(page)).toHaveValue('');
    await expect(sortie(page)).toContainText('fin\n>>> ');
    expect((await journal(page)).commandes).toEqual([code]);
    await expect(sortie(page)).not.toContainText('paste mode');
    await expect(sortie(page)).not.toContainText('===');
    // It comes back whole; inside it, the arrows move the cursor.
    await saisie(page).press('ArrowUp');
    await expect(saisie(page)).toHaveValue(code);
    await saisie(page).press('ArrowUp');
    await saisie(page).press('Shift+Enter');
    await expect(saisie(page)).toHaveValue(/^for .*\n.*\n.*\n.*$/);
  });

  test('a block typed line by line: its prompt, its spaces, its end', async ({ page }) => {
    await connecter(page);
    const invite = page.locator('.saisie-invite');
    await expect(invite).toHaveText('>>>');
    await taper(page, 'for i in range(2):');
    await expect(invite).toHaveText('...');
    await expect(saisie(page)).toHaveAttribute('placeholder', TEXTES.saisieAide.bloc);
    // As the REPL: the indentation is there, and can be changed.
    await expect(saisie(page)).toHaveValue('    ');
    await saisie(page).press('End');
    await page.keyboard.type("print('a')");
    await page.keyboard.press('Enter');
    await expect(saisie(page)).toHaveValue('    ');
    // An accent there would be lost: refused, and the text stays.
    await saisie(page).fill("    print('é')");
    await saisie(page).press('Enter');
    await expect(messages(page)).toContainText(TEXTES.saisieRefusBloc);
    await expect(saisie(page)).toHaveValue("    print('é')");
    await saisie(page).fill('    ');
    await saisie(page).press('Enter');
    await expect(sortie(page)).toContainText('a\na\n>>> ');
    expect((await journal(page)).commandes).toEqual(["for i in range(2):\n    print('a')\n"]);
    await expect(saisie(page)).toHaveValue('');
    await expect(sortie(page)).toContainText("...     print('a')\n");
    expect(await sortie(page).textContent()).not.toContain('\b');
    await expect(invite).toHaveText('>>>');
  });

  test('a block in a block, a line less indented, and Ctrl-C', async ({ page }) => {
    await connecter(page);
    await taper(page, 'for i in range(2):');
    await expect(saisie(page)).toHaveValue('    ');
    await page.keyboard.type('if i:');
    await page.keyboard.press('Enter');
    await expect(saisie(page)).toHaveValue('        ');
    await page.keyboard.type('x = 1');
    await page.keyboard.press('Enter');
    await expect(saisie(page)).toHaveValue('        ');
    await taper(page, "    print('b')");
    await expect(saisie(page)).toHaveValue('    ');
    await page.keyboard.press('Enter');
    await expect(sortie(page)).toContainText('b\nb\n>>> ');
    expect((await journal(page)).commandes).toEqual([
      "for i in range(2):\n    if i:\n        x = 1\n    print('b')\n",
    ]);
    await taper(page, 'while True:');
    await expect(saisie(page)).toHaveValue('    ');
    await bouton(page, 'Ctrl-C').click();
    await expect(page.locator('.saisie-invite')).toHaveText('>>>');
    await expect(saisie(page)).toHaveValue('');
  });

  test('Shift+Enter keeps the indentation too', async ({ page }) => {
    await connecter(page);
    await saisie(page).fill('for i in range(2):');
    await saisie(page).press('Shift+Enter');
    await expect(saisie(page)).toHaveValue('for i in range(2):\n    ');
    await page.keyboard.type("print('é')");
    await page.keyboard.press('Enter');
    await expect(sortie(page)).toContainText('é\né\n>>> ');
  });

  test('Backspace takes a whole level of the indentation', async ({ page }) => {
    await connecter(page);
    await taper(page, 'for i in range(2):');
    await page.keyboard.type('if i:');
    await page.keyboard.press('Enter');
    await expect(saisie(page)).toHaveValue('        ');
    await page.keyboard.press('Backspace');
    await expect(saisie(page)).toHaveValue('    ');
    await page.keyboard.type('ab');
    await page.keyboard.press('Backspace');
    await expect(saisie(page)).toHaveValue('    a');
    // The cursor in the indentation, then a selection.
    await saisie(page).evaluate((e) => e.setSelectionRange(4, 4));
    await page.keyboard.press('Backspace');
    await expect(saisie(page)).toHaveValue('a');
    await saisie(page).fill('    a');
    await saisie(page).evaluate((e) => e.setSelectionRange(3, 4));
    await page.keyboard.press('Backspace');
    await expect(saisie(page)).toHaveValue('   a');
  });

  test('input(): an answer with an accent is refused, not cut', async ({ page }) => {
    await connecter(page);
    await taper(page, "print(input('Nom ? '))");
    await expect(sortie(page)).toContainText('Nom ? ');
    await saisie(page).fill('Zoé');
    await saisie(page).press('Enter');
    await expect(messages(page)).toContainText(TEXTES.saisieRefusReponse);
    await expect(saisie(page)).toHaveValue('Zoé');
    await taper(page, 'Zoe');
    await expect(sortie(page)).toContainText('Nom ? Zoe\nZoe\n>>> ');
  });

  test('input() in a program: the line takes the answer', async ({ page }) => {
    const programme = "nom = input('Nom ? ')\nprint('Bonjour', nom)\n";
    await connecter(page);
    await ecrire(page, programme);
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toContainText('Nom ? ');
    await expect(saisie(page)).toHaveAttribute('placeholder', TEXTES.saisieAide.entree);
    await expect(page.locator('.saisie-invite')).toHaveText('?');
    await saisie(page).fill('Zoé');
    await saisie(page).press('Enter');
    await expect(messages(page)).toContainText(TEXTES.saisieRefusEntree);
    await expect(saisie(page)).toHaveValue('Zoé');
    await taper(page, 'Zoe');
    await expect(sortie(page)).toContainText('Nom ? Zoe\nBonjour Zoe\n', { useInnerText: false });
    await expect(messages(page)).not.toContainText(TEXTES.saisieRefusEntree);
    await expect(messages(page)).toContainText(TEXTES.programmeTermine);

    // Ctrl-C stops the one that waits.
    await bouton(page, 'Essayer').click();
    await expect(saisie(page)).toHaveAttribute('placeholder', TEXTES.saisieAide.entree);
    await expect(sortie(page)).toHaveText('Nom ? ', { useInnerText: false });
    await bouton(page, 'Ctrl-C').click();
    await expect(messages(page)).toContainText('Programme arrêté.');
  });

  test('what is typed while the prompt is looked for is kept', async ({ page }) => {
    await connecter(page);
    await saisie(page).fill('1+1');
    await saisie(page).press('Enter');
    await page.keyboard.type('2+2', { delay: 25 });
    await expect(sortie(page)).toContainText('2\n>>> ');
    await expect(saisie(page)).toHaveValue('2+2');
    // Even sent at once, the lines go one after the other.
    for (const texte of ['3+3', '4+4', '5+5']) {
      await saisie(page).fill(texte);
      await page.keyboard.press('Enter');
    }
    await expect(sortie(page)).toContainText('10\n>>> ');
    expect((await journal(page)).commandes).toEqual(['1+1', '3+3', '4+4', '5+5']);
  });

  test('the arrows bring the lines back, even after the console was hidden', async ({ page }) => {
    await connecter(page);
    await taper(page, '1+1');
    await taper(page, '2+2');
    await saisie(page).fill('en cours');
    await bouton(page, 'Afficher ou masquer le panneau du bas').click();
    await expect(saisie(page)).toHaveCount(0);
    await bouton(page, 'Afficher ou masquer le panneau du bas').click();
    await expect(saisie(page)).toHaveValue('en cours');
    await saisie(page).press('ArrowUp');
    await expect(saisie(page)).toHaveValue('2+2');
    await saisie(page).press('ArrowUp');
    await expect(saisie(page)).toHaveValue('1+1');
    await saisie(page).press('ArrowDown');
    await saisie(page).press('ArrowDown');
    await expect(saisie(page)).toHaveValue('en cours');
  });

  test('the control keys stay in the field', async ({ page }) => {
    await connecter(page);
    await saisie(page).focus();
    await page.keyboard.press('Control+b');
    await page.keyboard.press('Control+j');
    for (const nom of [
      'Afficher ou masquer le panneau de gauche',
      'Afficher ou masquer le panneau du bas',
    ]) {
      await expect(bouton(page, nom)).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(saisie(page)).toBeFocused();
  });

  test('Ctrl-C ends a command that runs, with the button or the key', async ({ page }) => {
    await connecter(page);
    for (const interrompre of [
      () => bouton(page, 'Ctrl-C').click(),
      () => saisie(page).press('Control+c'),
    ]) {
      await taper(page, 'while True: pass');
      await expect(page.locator('.saisie-invite')).toHaveText('...');
      await saisie(page).press('Enter'); // MicroPython waits for the end of the block
      await expect(bouton(section(page), TEXTES.carteLire)).toBeDisabled();
      await interrompre();
      await expect(sortie(page)).toContainText(/KeyboardInterrupt: \n>>> $/);
      await expect(bouton(section(page), TEXTES.carteLire)).toBeEnabled();
      await bouton(page, 'Effacer la console').click();
    }
  });

  test('Essayer stops the command that runs', async ({ page }) => {
    await connecter(page);
    await ecrire(page, "print('essai')");
    await taper(page, 'while True: pass');
    await expect(page.locator('.saisie-invite')).toHaveText('...');
    await saisie(page).press('Enter');
    await expect(bouton(section(page), TEXTES.carteLire)).toBeDisabled();
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toHaveText('essai\n', { useInnerText: false });
  });

  test('Ctrl-D starts the main.py of the board; the field waits for its end', async ({ page }) => {
    await connecter(page, { fichiers: { 'main.py': "while True: print('tour')" } });
    await taper(page, '1+1');
    await bouton(page, 'Ctrl-D').click();
    await expect(sortie(page)).toContainText('tour');
    await expect(saisie(page)).not.toBeEditable();
    await expect(bouton(page, 'Ctrl-C')).toBeDisabled();
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText('Programme arrêté.');
    await expect(saisie(page)).toBeEditable();
    await taper(page, '2+2');
    await expect(sortie(page)).toContainText('4');
  });

  test('Ctrl-D while a program of Essayer runs stops it, then starts main.py', async ({ page }) => {
    await connecter(page, { fichiers: { 'main.py': "while True: print('tour')" } });
    await ecrire(page, "while True: print('essai')");
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toContainText('essai');
    await expect(bouton(page, 'Ctrl-C')).toBeDisabled();
    await expect(bouton(page, 'Ctrl-D')).toBeEnabled();
    await bouton(page, 'Ctrl-D').click();
    await expect(sortie(page)).toContainText('tour');
    await bouton(page, 'Arrêter').click();
    await expect(messages(page)).toContainText('Programme arrêté.');
  });

  test('the files of the board, then typing again', async ({ page }) => {
    await connecter(page, { fichiers: { 'a.py': 'a' } });
    await taper(page, '1+1');
    await bouton(section(page), TEXTES.carteLire).click();
    await expect(section(page).getByRole('listitem')).toHaveCount(1);
    await taper(page, '2+2');
    await expect(sortie(page)).toHaveText('>>> 1+1\n2\n>>> \n>>> 2+2\n4\n>>> ', {
      useInnerText: false,
    });
  });

  test('unplugged: the field waits for the board, its text stays', async ({ page }) => {
    await connecter(page);
    await taper(page, '1+1');
    await saisie(page).fill('suite');
    await debrancher(page);
    await expect(saisie(page)).not.toBeEditable();
    await expect(saisie(page)).toHaveValue('suite');
  });
});
