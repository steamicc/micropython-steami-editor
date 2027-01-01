// « Préparer les cartes » (#preparer) with the simulated board: every path that
// needs no real flash of the DAPLink or of the radio stack (the sequence of the
// radio stack is tested in src/preparer/preparation.test.mjs and in the
// package).
import { expect, test } from '@playwright/test';
import epinglageDaplink from '../epinglage/daplink.json' with { type: 'json' };
import epinglage from '../epinglage/firmware.json' with { type: 'json' };
import { TEXTES } from '../src/textes/fr.mjs';
import { DAPLINK_EPINGLE, installerFausseCarte } from './fausseCarte.mjs';
import { permettreCopie, texteColle } from './navigateurs.mjs';

const STEAMI = '0839000012345678';
const AUTRE_STEAMI = '0839000087654321';
const DAPLINK_ANCIEN = { numero: 3, date: 20261125 };
const RADIO_A_JOUR = { fus: [1, 2, 0], pile: [1, 20, 0] };
const CAPTURES = process.env.CAPTURES_PREPARER;

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const journal = (page) => page.evaluate(() => window.__carte.journal);
const resultat = (page) => page.locator('.resultat-preparation');
const ligneRecap = (page, numero) => page.locator(`tr[data-carte="${numero}"]`);
const etapesDaplink = (page) => page.getByRole('group', { name: 'Mise à jour du DAPLink' });

async function ouvrir(page, options) {
  await installerFausseCarte(page, { numeroSerie: STEAMI, radio: RADIO_A_JOUR, ...options });
  await page.goto('/#preparer');
  await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
}

async function capturer(page, nom) {
  if (!CAPTURES) return;
  for (const largeur of [1280, 700]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.screenshot({ path: `${CAPTURES}/${nom}-${largeur}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

test('a board up to date: ready without any flash, in the summary', async ({ page }) => {
  await ouvrir(page);
  await expect(page.getByText(/efface le programme et les fichiers de chaque carte/)).toBeVisible();
  await capturer(page, '1-depart');
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  expect((await journal(page)).flashs).toHaveLength(0);
  const lignes = page.locator('.lignes-preparation');
  await expect(lignes.locator('[data-ligne="daplink"]')).toContainText(
    `à jour (${epinglageDaplink.release})`,
  );
  await expect(lignes.locator('[data-ligne="pile"]')).toContainText('à jour (1.20.0)');
  await expect(lignes.locator('[data-ligne="micropython"]')).toContainText('à jour');
  await expect(lignes.locator('[data-ligne="revision"]')).toContainText('à jour (131)');
  // A V1c needs none of the drivers of the V1a and V1b boards.
  await expect(lignes.locator('[data-ligne="pilotes"]')).toContainText('sans objet');
  expect((await journal(page)).zones).toEqual([]);
  await expect(ligneRecap(page, STEAMI)).toContainText('prête');
  await expect(page.locator('[data-compteur]')).toHaveText('1 carte · 1 prête');
  await expect(page.getByText(/brancher la suivante/)).toBeVisible();

  // Kept in the browser: a reload finds the summary.
  await page.reload();
  await expect(ligneRecap(page, STEAMI)).toContainText('prête');
  await expect(bouton(page, 'Connecter une carte')).toBeVisible();

  // The same board again: already ready, left as it is.
  await bouton(page, 'Connecter une carte').click();
  await expect(page.getByText(`La carte ${STEAMI} est déjà préparée`)).toBeVisible();
  await bouton(page, 'Laisser telle quelle').click();
  await expect(resultat(page)).toContainText('déjà préparée');
  // The lines say what was so at its preparation: the board is not read again.
  await expect(page.locator('.lignes-preparation')).not.toContainText('à vérifier');
  await expect(page.locator('[data-ligne="pile"]')).toContainText(
    'à jour lors de la préparation (1.20.0)',
  );
  expect((await journal(page)).flashs).toHaveLength(0);

  // « Nouvelle série », confirmed, empties the summary.
  await bouton(page, 'Nouvelle série').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Effacer et recommencer' }).click();
  await expect(bouton(page, 'Commencer la série')).toBeVisible();
  await expect(page.locator('tr[data-carte]')).toHaveCount(0);
});

test('an older MicroPython: installed (do not unplug, beforeunload), then ready', async ({
  page,
}) => {
  await ouvrir(page, { version: 'v0.50.0', dureeFlash: 1500 });
  await bouton(page, 'Commencer la série').click();
  const consigne = page.getByText(/ne pas débrancher la carte, ne pas appuyer sur Reset/);
  await expect(consigne).toBeVisible();
  const retenu = () =>
    page.evaluate(() => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
  expect(await retenu()).toBe(true);
  await expect(resultat(page)).toHaveText('Carte prête.');
  await expect(consigne).toHaveCount(0);
  expect(await retenu()).toBe(false);
  expect((await journal(page)).flashs).toHaveLength(1);
  await expect(ligneRecap(page, STEAMI)).toContainText(`v0.50.0 → ${epinglage.version}`);
});

test('« Déconnecter » between two boards: the board is released, then the series goes on (#283)', async ({
  page,
}) => {
  await ouvrir(page);
  // No board connected yet: nothing to disconnect.
  await expect(bouton(page, 'Déconnecter')).toHaveCount(0);
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  await expect(page.locator('.etat-carte')).toHaveText('Carte connectée');

  await bouton(page, 'Déconnecter').click();
  await expect(page.locator('.etat-carte')).toHaveText('Carte non connectée');
  await expect(bouton(page, 'Déconnecter')).toHaveCount(0);
  // The focus is not lost with the button: it goes to the next action.
  await expect(bouton(page, 'Connecter une carte')).toBeFocused();
  // The result of the board prepared stays, and the series goes on.
  await expect(resultat(page)).toHaveText('Carte prête.');
  await expect(ligneRecap(page, STEAMI)).toContainText('prête');
  await bouton(page, 'Connecter une carte').click();
  await expect(page.getByText(`La carte ${STEAMI} est déjà préparée`)).toBeVisible();
  // Waiting for an answer is a step: no disconnection then.
  await expect(bouton(page, 'Déconnecter')).toHaveCount(0);
  await bouton(page, 'Laisser telle quelle').click();
  await expect(bouton(page, 'Déconnecter')).toBeEnabled();
});

test('a board that is not a STeaMi: refused, nothing done, not in the series', async ({ page }) => {
  await ouvrir(page, { numeroSerie: '9900000000000001', version: 'v0.50.0' });
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toContainText('Carte non STeaMi');
  await expect(page.locator('tr[data-carte]')).toHaveCount(0);
  const j = await journal(page);
  expect(j.flashs).toHaveLength(0);
  expect(j.radios).toBe(0);
});

test('an older DAPLink: guided steps, nothing else, then the same board goes on', async ({
  page,
}) => {
  await ouvrir(page, { daplink: DAPLINK_ANCIEN, version: 'v0.50.0' });
  await bouton(page, 'Commencer la série').click();
  await expect(etapesDaplink(page)).toBeVisible();
  // The steps take the focus, to be read.
  await expect(etapesDaplink(page)).toBeFocused();
  await expect(
    etapesDaplink(page).getByRole('link', { name: 'Télécharger le firmware' }),
  ).toHaveAttribute('href', /daplink\/firmware\.bin$/);
  // No way to skip the DAPLink, nor to disconnect while a step runs.
  await expect(page.getByRole('button', { name: /Passer|Plus tard/ })).toHaveCount(0);
  await expect(bouton(page, 'Déconnecter')).toHaveCount(0);
  await expect(page.locator('[data-ligne="pile"]')).toContainText('en attente du DAPLink');
  await expect(page.locator('[data-ligne="micropython"]')).toContainText('en attente du DAPLink');
  expect((await journal(page)).flashs).toHaveLength(0);
  await capturer(page, '2-daplink');

  // The teacher updates the DAPLink: the board leaves, comes back.
  await page.evaluate((d) => {
    window.__carte.debrancher();
    window.__carte.changer({ daplink: d });
    window.__carte.rebrancher();
  }, DAPLINK_EPINGLE);
  await bouton(page, 'Reconnecter la carte').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  expect((await journal(page)).flashs).toHaveLength(1);
  await expect(ligneRecap(page, STEAMI)).toContainText(
    `2026-11-25.3 → ${epinglageDaplink.release}`,
  );
  await expect(ligneRecap(page, STEAMI)).toContainText('prête');
});

test('another board plugged after the DAPLink steps: the first is « inachevée : DAPLink », the new one is prepared (Review Focus 2)', async ({
  page,
}) => {
  await ouvrir(page, { daplink: DAPLINK_ANCIEN });
  await bouton(page, 'Commencer la série').click();
  await expect(etapesDaplink(page)).toBeVisible();
  await page.evaluate(
    ({ numero, d }) => {
      window.__carte.debrancher();
      window.__carte.changer({ numeroSerie: numero, daplink: d });
      window.__carte.rebrancher();
    },
    { numero: AUTRE_STEAMI, d: DAPLINK_EPINGLE },
  );
  await bouton(page, 'Reconnecter la carte').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  await expect(page.getByRole('heading', { name: `Carte ${AUTRE_STEAMI}` })).toBeVisible();
  await expect(ligneRecap(page, STEAMI)).toContainText('inachevée : DAPLink');
  await expect(ligneRecap(page, AUTRE_STEAMI)).toContainText('prête');
  await expect(page.locator('[data-compteur]')).toHaveText('2 cartes · 1 prête');
  expect((await journal(page)).flashs).toHaveLength(0);
  await capturer(page, '4-serie');
});

test('FUS 1.1: set aside, DapLink-EasyFlash; the summary is copied and downloaded', async ({
  page,
  context,
}) => {
  await permettreCopie(context);
  await ouvrir(page, { radio: { fus: [1, 1, 0], pile: [1, 13, 0] }, version: 'v0.50.0' });
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toContainText('Carte à mettre de côté. DapLink-EasyFlash');
  await expect(ligneRecap(page, STEAMI)).toContainText(
    'à mettre de côté : DapLink-EasyFlash (FUS 1.1.0 trop ancien)',
  );
  expect((await journal(page)).flashs).toHaveLength(0);
  await capturer(page, '3-de-cote');

  await bouton(page, 'Copier').click();
  await expect(page.getByText('Récapitulatif copié.')).toBeVisible();
  expect(await texteColle(context)).toContain(`${STEAMI} : à mettre de côté : DapLink-EasyFlash`);
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    bouton(page, 'Télécharger en CSV').click(),
  ]);
  expect(telechargement.suggestedFilename()).toBe('preparation-cartes.csv');
});

test('keyboard: the series starts from the keyboard, and « Retour à l’éditeur » goes back', async ({
  page,
}) => {
  await ouvrir(page);
  await bouton(page, 'Commencer la série').focus();
  await page.keyboard.press('Enter');
  await expect(resultat(page)).toHaveText('Carte prête.');
  await bouton(page, 'Connecter une carte').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('link', { name: 'Retour à l’éditeur' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
});

test('leaving during the DAPLink steps: return disabled, confirmed leave makes the board « inachevée », then it is resumed (review I2)', async ({
  page,
}) => {
  await ouvrir(page, { daplink: DAPLINK_ANCIEN });
  await bouton(page, 'Commencer la série').click();
  await expect(etapesDaplink(page)).toBeVisible();
  await expect(bouton(page, 'Retour à l’éditeur')).toBeDisabled();
  await expect(
    page.getByText('Finir la carte en cours avant de revenir à l’éditeur.'),
  ).toBeVisible();
  await capturer(page, '5-retour-bloque');

  // Declined: stays.
  page.once('dialog', (d) => d.dismiss());
  await page.evaluate(() => {
    window.location.hash = '';
  });
  await expect(etapesDaplink(page)).toBeVisible();
  await expect(page).toHaveURL(/#preparer$/);

  // Confirmed: the editor, and the board « inachevée : DAPLink ».
  page.once('dialog', (d) => d.accept());
  await page.evaluate(() => {
    window.location.hash = '';
  });
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = '#preparer';
  });
  await expect(ligneRecap(page, STEAMI)).toContainText('inachevée : DAPLink');
  await expect(ligneRecap(page, STEAMI)).toContainText('2026-11-25.3 → ?');
  await expect(page.getByRole('link', { name: 'Retour à l’éditeur' })).toBeVisible();

  // Plugged back: resumed, and said so.
  await bouton(page, 'Connecter une carte').click();
  await expect(
    page.getByText('Cette carte est déjà dans le récapitulatif (inachevée : DAPLink)'),
  ).toBeVisible();
  await expect(etapesDaplink(page)).toBeVisible();
});

test('during an installation, the address cannot leave #preparer', async ({ page }) => {
  await ouvrir(page, { version: 'v0.50.0', dureeFlash: 3000 });
  await bouton(page, 'Commencer la série').click();
  await expect(page.getByText(/ne pas débrancher la carte/)).toBeVisible();
  let dialogue = false;
  page.on('dialog', (d) => {
    dialogue = true;
    d.dismiss();
  });
  await page.evaluate(() => {
    window.location.hash = '';
  });
  await expect(page).toHaveURL(/#preparer$/);
  await expect(page.getByText(/ne pas débrancher la carte/)).toBeVisible();
  await expect(resultat(page)).toHaveText('Carte prête.');
  expect(dialogue).toBe(false);
});

test('the editor sends a project: the series waits for the end of the send (final review I-2)', async ({
  page,
}) => {
  await installerFausseCarte(page, {
    numeroSerie: STEAMI,
    radio: RADIO_A_JOUR,
    dureeEcriture: 400,
  });
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await page.locator('.cm-content').fill(`print('${'x'.repeat(3000)}')`);
  await bouton(page, 'Envoyer sur la carte').click();
  await expect(page.locator('.etat-carte-echange')).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = '#preparer';
  });
  await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
  await expect(bouton(page, 'Commencer la série')).toBeDisabled();
  await expect(page.getByText(TEXTES.preparerEditeurOccupe)).toBeVisible();
  // The send ends, untouched: the series can start.
  await expect(bouton(page, 'Commencer la série')).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText(TEXTES.preparerEditeurOccupe)).toHaveCount(0);
  expect(await page.evaluate(() => window.__carte.fichiers()['main.py'])).toContain('xxx');
  expect((await journal(page)).melanges).toEqual([]);
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
});

test('a board being prepared when the editor comes back: its board actions wait (final review I-2)', async ({
  page,
}) => {
  await ouvrir(page, { dureeRadio: 1500 });
  await bouton(page, 'Commencer la série').click();
  await expect(page.locator('.lignes-preparation')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.evaluate(() => {
    window.location.hash = '';
  });
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await expect(bouton(page, 'Essayer')).toBeDisabled();
  await expect(bouton(page, 'Envoyer sur la carte')).toBeDisabled();
  // The preparation stops at its next step (the board « inachevée »).
  await expect(bouton(page, 'Essayer')).toBeEnabled({ timeout: 10_000 });
  expect((await journal(page)).melanges).toEqual([]);
});

test('the board unplugged during the DAPLink steps: the message names « Reconnecter la carte » (V1c test)', async ({
  page,
}) => {
  await ouvrir(page, { daplink: DAPLINK_ANCIEN });
  await bouton(page, 'Commencer la série').click();
  await expect(etapesDaplink(page)).toBeVisible();
  await page.evaluate(() => window.__carte.debrancher());
  await expect(page.getByText(/La carte a été déconnectée/)).toBeVisible();
  await expect(page.getByText(/« Essayer/)).toHaveCount(0);
  await expect(page.getByText(/cliquer sur « Reconnecter la carte »/)).toBeVisible();
});

test('access refused by the system: what to do on this screen, and the udev rule', async ({
  page,
}) => {
  await ouvrir(page);
  await page.evaluate(() => {
    navigator.usb.requestDevice = async () => {
      throw new DOMException('Access denied.', 'SecurityError');
    };
  });
  await bouton(page, 'Commencer la série').click();
  const erreur = page.getByRole('alert');
  await expect(erreur).toContainText('Accès à la carte refusé par le système.');
  await expect(erreur).not.toContainText(/\.bin|Arduino|lancer le programme/);
  await capturer(page, 'acces-refuse');
  await expect(page.getByRole('link', { name: TEXTES.reglesUdev })).toBeVisible();
});

test('the summary copied gives the versions before → after (V1c test)', async ({
  page,
  context,
}) => {
  await permettreCopie(context);
  await ouvrir(page, { version: 'v0.50.0' });
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  await bouton(page, 'Copier').click();
  expect(await texteColle(context)).toBe(
    `${STEAMI} : prête (DAPLink ${epinglageDaplink.release} (inchangée), pile radio 1.20.0 (inchangée), MicroPython v0.50.0 → ${epinglage.version}, révision 131 (inchangée), pilotes V1a/V1b sans objet)\n`,
  );
});

test('a V1c without a revision code: written in its configuration zone, the rest is kept', async ({
  page,
}) => {
  await ouvrir(page, { zone: '{"name":"STeaMi-7","tc":{"bme":{"o":-0.50}}}' });
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  await expect(page.locator('[data-ligne="revision"]')).toContainText('écrite (131)');
  expect((await journal(page)).zones).toEqual([
    '{"rev":131,"name":"STeaMi-7","tc":{"bme":{"o":-0.50}}}',
  ]);
  await expect(ligneRecap(page, STEAMI)).toContainText('aucune → 131');
  await capturer(page, '6-revision');
});

test('a V1a or V1b without a code: nothing written, ready with a note', async ({ page }) => {
  await ouvrir(page, { capteurs: 'V1ab', zone: '' });
  await bouton(page, 'Commencer la série').click();
  // Once the pinned firmware no longer holds their drivers, they are installed first.
  await expect(resultat(page)).toContainText('Carte prête.', { timeout: 20_000 });
  await expect(resultat(page)).toContainText(TEXTES.revisionV1ab, { ignoreCase: true });
  const index = await (await page.request.get('/bibliotheques/index.json')).json();
  const pilotes = index.bibliotheques.filter((b) => b.condition === 'v1ab');
  const fichiers = Object.keys(await page.evaluate(() => window.__carte.fichiers()));
  expect(fichiers.filter((nom) => nom.startsWith('lib/')).sort()).toEqual(
    pilotes.flatMap((b) => b.fichiers.map((f) => `lib/${f.nom}`)).sort(),
  );
  await expect(ligneRecap(page, STEAMI)).toContainText(`prête (${TEXTES.revisionV1ab})`);
  expect((await journal(page)).zones).toEqual([]);
  await capturer(page, '7-revision-note');
});

test('the summary fits in its frame with a V1a or V1b, « Résultat » stays readable (#321)', async ({
  page,
}) => {
  // The serial number of a real DAPLink: 48 characters.
  const numeroSerie = '0839000012345678'.repeat(3);
  await ouvrir(page, { numeroSerie, capteurs: 'V1ab', zone: '', version: 'v0.50.0' });
  await bouton(page, 'Commencer la série').click();
  await expect(ligneRecap(page, numeroSerie)).toContainText(`prête (${TEXTES.revisionV1ab})`, {
    timeout: 20_000,
  });
  const cadre = page.locator('.recapitulatif-defilement');
  expect(await cadre.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  const colonne = ligneRecap(page, numeroSerie).locator('td').last();
  expect((await colonne.boundingBox()).width).toBeGreaterThanOrEqual(200);
  await capturer(page, '8-largeur');
});

test('the writing of the code fails: a failure, done again when the board is plugged back', async ({
  page,
}) => {
  await ouvrir(page, { zone: '{"name":"B"}', zoneEchoue: true });
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toContainText(TEXTES.raisonRevision, { ignoreCase: true });
  await page.evaluate(() => {
    window.__carte.debrancher();
    window.__carte.changer({ zoneEchoue: false });
    window.__carte.rebrancher();
  });
  await bouton(page, 'Connecter une carte').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  expect((await journal(page)).zones).toEqual(['{"rev":131,"name":"B"}']);
});

test('unplugged while its zone is erased: unfinished, its settings come back, even in a new series', async ({
  page,
}) => {
  await ouvrir(page, { zone: '{"name":"B"}', zonePerdue: true });
  await bouton(page, 'Commencer la série').click();
  await expect(ligneRecap(page, STEAMI)).toContainText('inachevée : code de révision');
  await bouton(page, 'Nouvelle série').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Effacer et recommencer' }).click();
  await page.evaluate(() => {
    window.__carte.changer({ zonePerdue: false });
    window.__carte.rebrancher();
  });
  await bouton(page, 'Commencer la série').click();
  await expect(resultat(page)).toHaveText('Carte prête.');
  expect((await journal(page)).zones).toEqual(['{"rev":131,"name":"B"}']);
});

test('a second #preparer tab stays read-only while the first prepares, then takes over cleanly', async ({
  context,
}) => {
  const premiere = await context.newPage();
  await ouvrir(premiere, { version: 'v0.50.0', dureeFlash: 1500 });
  await bouton(premiere, 'Commencer la série').click();
  await expect(premiere.getByText(/ne pas débrancher la carte/)).toBeVisible();

  // Second tab opens during A's preparation: read-only, does not mark A unfinished.
  const seconde = await context.newPage();
  await ouvrir(seconde, { numeroSerie: AUTRE_STEAMI });
  await expect(seconde.getByText(TEXTES.preparerOuvertAilleurs)).toBeVisible();
  await expect(bouton(seconde, 'Connecter une carte')).toBeDisabled();
  await expect(ligneRecap(seconde, STEAMI)).not.toContainText('inachevée');

  // First tab finishes A: second tab sees A ready live.
  await expect(resultat(premiere)).toHaveText('Carte prête.');
  await expect(ligneRecap(seconde, STEAMI)).toContainText('prête');

  // First tab closes: second tab becomes writable and prepares B without overwriting A.
  await premiere.close();
  await expect(seconde.getByText(TEXTES.preparerOuvertAilleurs)).toHaveCount(0);
  await expect(bouton(seconde, 'Connecter une carte')).toBeEnabled();
  await bouton(seconde, 'Connecter une carte').click();
  await expect(resultat(seconde)).toHaveText('Carte prête.');
  await expect(ligneRecap(seconde, STEAMI)).toContainText('prête');
  await expect(ligneRecap(seconde, AUTRE_STEAMI)).toContainText('prête');
  await seconde.reload();
  await expect(ligneRecap(seconde, STEAMI)).toContainText('prête');
  await expect(ligneRecap(seconde, AUTRE_STEAMI)).toContainText('prête');
});
