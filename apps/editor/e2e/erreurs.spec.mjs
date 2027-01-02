// The Python errors explained above the output of the console, and their line in the
// code, over the simulated board.
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { agirFichier, choisirCarte } from './menuFichiers.mjs';
import { remplir, verifierEnVue } from './navigateurs.mjs';

const T = TEXTES.erreurs;
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const encart = (page) => page.getByRole('group', { name: TEXTES.erreurExplication });
const saisie = (page) => page.getByRole('textbox', { name: TEXTES.saisieEtiquette });
const ligneRouge = (page) => page.locator('.cm-ligne-erreur');
const voir = (page, fichier, ligne) => bouton(page, TEXTES.erreurVoir(fichier, ligne));

const trace = (cadres, erreur) =>
  `Traceback (most recent call last):\n${cadres.map((c) => `  File ${c}\n`).join('')}${erreur}\n`;
const tracer = (page, ...args) => page.evaluate((t) => window.__carte.tracer(t), trace(...args));

const PARENTHESE = "x = 1\nprint('a'\ny = 2\nz = 3\n";
const PRINCIPAL = 'import capteurs\n\nx = 1\nprint(x)\ncapteurs.lire()\necran2.show()\n';
const CAPTEURS = 'SEUIL = 3\n\ndef lire():\n    return 1 / 0\n';
const NOM_INCONNU = [['"<stdin>", line 6, in <module>'], "NameError: name 'ecran2' isn't defined"];
const TYPE_NOM = T.nom.titre('ecran2');

async function ouvrir(page, options, fichiers = {}) {
  await installerFausseCarte(page, options);
  const tous = { 'main.py': PRINCIPAL, 'capteurs.py': CAPTEURS, ...fichiers };
  const projet = {
    nom: 'Mesures',
    fichiers: Object.entries(tous).map(([nom, contenu]) => ({ nom, contenu })),
  };
  await page.goto(`/#${await encoderPartage(projet)}`);
  await expect(page.getByRole('tab', { name: 'capteurs.py' })).toBeVisible();
  await choisirCarte(page);
}

const essayer = (page) => bouton(page, TEXTES.essayer).click();

test('an error in main.py: explained, and a click goes to its line', async ({ page }) => {
  await ouvrir(page);
  await tracer(page, ...NOM_INCONNU);
  await page.getByRole('tab', { name: 'capteurs.py' }).click();
  await essayer(page);
  await expect(encart(page)).toContainText(TYPE_NOM);
  await expect(encart(page)).toContainText(T.nom.conseil('ecran2'));
  // The error as the board gave it stays under it.
  await expect(sortie(page)).toContainText('File "<stdin>", line 6, in <module>');
  await expect(sortie(page).getByText(/NameError/)).toBeInViewport();
  await expect(ligneRouge(page)).toHaveCount(0);

  await voir(page, 'main.py', 6).click();
  await expect(page.getByRole('tab', { name: 'main.py' })).toHaveAttribute('aria-selected', 'true');
  await expect(ligneRouge(page)).toHaveText('ecran2.show()');
  await expect(page.locator('.cm-activeLine')).toHaveText('ecran2.show()');
  await expect(page.locator('.cm-content')).toBeFocused();
});

test('a second click brings the cursor back to the same line', async ({ page }) => {
  await ouvrir(page);
  await tracer(page, ...NOM_INCONNU);
  await essayer(page);
  await voir(page, 'main.py', 6).click();
  await expect(page.locator('.cm-activeLine')).toHaveText('ecran2.show()');
  await page.keyboard.press('Control+Home');
  await expect(page.locator('.cm-activeLine')).toHaveText('import capteurs');
  await voir(page, 'main.py', 6).click();
  await expect(page.locator('.cm-activeLine')).toHaveText('ecran2.show()');
  await expect(page.locator('.cm-content')).toBeFocused();
  // From another file too.
  await page.getByRole('tab', { name: 'capteurs.py' }).click();
  await expect(ligneRouge(page)).toHaveCount(0);
  await voir(page, 'main.py', 6).click();
  await expect(ligneRouge(page)).toHaveText('ecran2.show()');
});

for (const [action, texte, dossier] of [
  ['Essayer', TEXTES.essayer, '/ram/'],
  ['Envoyer', TEXTES.envoyer, ''],
]) {
  test(`${action}, an error in a module of the project, with the keyboard`, async ({ page }) => {
    await ouvrir(page);
    const premier = action === 'Essayer' ? '<stdin>' : 'main.py';
    await tracer(
      page,
      [`"${premier}", line 5, in <module>`, `"${dossier}capteurs.py", line 4, in lire`],
      'ZeroDivisionError: divide by zero',
    );
    await bouton(page, texte).click();
    await expect(encart(page)).toContainText(T.zero.titre);
    await bouton(page, TEXTES.consoleEffacerNom).focus();
    await page.keyboard.press('Tab');
    await expect(bouton(page, TEXTES.panneauBasAgrandir)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(voir(page, 'capteurs.py', 4)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'capteurs.py' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(ligneRouge(page)).toHaveText('    return 1 / 0');
    await expect(page.locator('.cm-activeLine')).toHaveText('    return 1 / 0');
  });
}

test('an error in a module of the board only: explained, without a link', async ({ page }) => {
  await ouvrir(page);
  await tracer(page, ['"steami/capteurs.py", line 4, in lire'], 'OSError: [Errno 19] ENODEV');
  await essayer(page);
  await expect(encart(page)).toContainText(`${T.introuvable.titre} (code 19, ENODEV)`);
  await expect(encart(page)).toContainText(T.chemin);
  await expect(encart(page).getByRole('button')).toHaveCount(0);
});

test('an error typed in the console: explained, without a link to main.py', async ({ page }) => {
  await ouvrir(page);
  await essayer(page);
  await expect(page.getByText(TEXTES.programmeTermine)).toBeVisible();
  await tracer(page, ['"<stdin>", line 1, in <module>'], "NameError: name 'ecran2' isn't defined");
  await saisie(page).fill('ecran2.show()');
  await saisie(page).press('Enter');
  await expect(encart(page)).toContainText(TYPE_NOM);
  await expect(encart(page).getByRole('button')).toHaveCount(0);
  // The next line takes it away.
  await page.evaluate(() => window.__carte.tracer(''));
  await saisie(page).fill('1+1');
  await saisie(page).press('Enter');
  await expect(sortie(page)).toContainText('>>> 1+1\n2\n>>> ');
  await expect(encart(page)).toHaveCount(0);
});

test('a program stopped, or that ends by itself: nothing to explain', async ({ page }) => {
  await ouvrir(page, {}, { 'main.py': "while True: print('tour')" });
  await essayer(page);
  await expect(sortie(page)).toContainText('tour');
  await bouton(page, TEXTES.arreter).click();
  await expect(page.getByText('Programme arrêté.')).toBeVisible();
  await expect(encart(page)).toHaveCount(0);
  // raise KeyboardInterrupt, in the program itself.
  await remplir(page, "print('fin')");
  await tracer(page, ['"<stdin>", line 1, in <module>'], 'KeyboardInterrupt: ');
  await essayer(page);
  await expect(sortie(page)).toContainText('KeyboardInterrupt');
  await expect(encart(page)).toHaveCount(0);
});

test('the explanation and the red line go with the next run, or with the output', async ({
  page,
}) => {
  await ouvrir(page);
  await tracer(page, ...NOM_INCONNU);
  await essayer(page);
  await voir(page, 'main.py', 6).click();
  await expect(ligneRouge(page)).toHaveCount(1);
  await page.evaluate(() => window.__carte.tracer(''));
  await essayer(page);
  await expect(page.getByText(TEXTES.programmeTermine)).toBeVisible();
  await expect(encart(page)).toHaveCount(0);
  await expect(ligneRouge(page)).toHaveCount(0);

  await tracer(page, ...NOM_INCONNU);
  await essayer(page);
  await expect(encart(page)).toBeVisible();
  // A new run: the line is marked when asked for, not before.
  await expect(ligneRouge(page)).toHaveCount(0);
  // Hidden and shown again, it is still there.
  await page.keyboard.press('Control+j');
  await expect(encart(page)).toHaveCount(0);
  await page.keyboard.press('Control+j');
  await expect(encart(page)).toContainText(TYPE_NOM);
  await bouton(page, TEXTES.consoleEffacerNom).click();
  await expect(encart(page)).toHaveCount(0);
});

test('the file changed since the run: no error, whatever is gone', async ({ page }) => {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await ouvrir(page);
  await tracer(
    page,
    ['"<stdin>", line 5, in <module>', '"/ram/capteurs.py", line 4, in lire'],
    'ZeroDivisionError: divide by zero',
  );
  await essayer(page);
  await expect(voir(page, 'capteurs.py', 4)).toBeVisible();
  // The faulty line is gone: the link disappears and the editor proposes to re-run.
  await page.getByRole('tab', { name: 'capteurs.py' }).click();
  await remplir(page, 'SEUIL = 3');
  await expect(voir(page, 'capteurs.py', 4)).toHaveCount(0);
  await expect(encart(page)).toContainText(TEXTES.erreurFichierModifie('capteurs.py'));
  await expect(bouton(page, TEXTES.erreurRelancer)).toBeVisible();
  await expect(ligneRouge(page)).toHaveCount(0);
  // The file is gone: the explanation stays, its button goes.
  await agirFichier(page, 'supprimer', 'capteurs.py');
  await bouton(page.getByRole('dialog'), TEXTES.supprimer).click();
  await expect(page.getByRole('tab', { name: 'capteurs.py' })).toHaveCount(0);
  await expect(encart(page)).toContainText(T.zero.titre);
  await expect(encart(page).getByRole('button')).toHaveCount(0);
  expect(erreurs).toEqual([]);
});

test('comment added above an error: « Voir la ligne » shifts to the faulty line, or asks to re-run when ambiguous', async ({
  page,
}) => {
  const code = 'x = 1\nprint(x)\necran2.show()\n';
  await ouvrir(page, {}, { 'main.py': code });
  await tracer(page, ['"<stdin>", line 3, in <module>'], "NameError: name 'ecran2' isn't defined");
  await essayer(page);
  await expect(voir(page, 'main.py', 3)).toBeVisible();

  // Adding a comment at the top shifts print(x) to line 3 and ecran2.show() to line 4.
  await remplir(page, `# commentaire\n${code}`);
  await expect(voir(page, 'main.py', 3)).toHaveCount(0);
  await expect(voir(page, 'main.py', 4)).toBeVisible();
  await voir(page, 'main.py', 4).click();
  await expect(ligneRouge(page)).toHaveText('ecran2.show()');

  // Modifying the faulty line clears the red highlight and proposes to re-run.
  await remplir(page, '# commentaire\nx = 1\nprint(x)\necran.show()\n');
  await expect(ligneRouge(page)).toHaveCount(0);
  await expect(voir(page, 'main.py', 4)).toHaveCount(0);
  await expect(encart(page)).toContainText(TEXTES.erreurFichierModifie('main.py'));
  await page.evaluate(() => window.__carte.tracer(''));
  await bouton(page, TEXTES.erreurRelancer).click();
  await expect(page.getByText(TEXTES.programmeTermine)).toBeVisible();
  await expect(encart(page)).toHaveCount(0);
});

test('identical statement added in another block after deleting the faulty one asks to re-run instead of jumping there', async ({
  page,
}) => {
  const avant = 'if mesure_disponible:\n    print(mesure)\nif debug:\n    pass\n';
  const apres = 'if mesure_disponible:\n    pass\nif debug:\n    print(mesure)\n';
  await ouvrir(page, {}, { 'main.py': avant });
  await tracer(page, ['"<stdin>", line 2, in <module>'], "NameError: name 'mesure' isn't defined");
  await essayer(page);
  await expect(voir(page, 'main.py', 2)).toBeVisible();
  await voir(page, 'main.py', 2).click();
  await expect(ligneRouge(page)).toHaveText('print(mesure)');

  await remplir(page, apres);
  await expect(voir(page, 'main.py', 2)).toHaveCount(0);
  await expect(voir(page, 'main.py', 4)).toHaveCount(0);
  await expect(ligneRouge(page)).toHaveCount(0);
  await expect(encart(page)).toContainText(TEXTES.erreurFichierModifie('main.py'));
  await expect(bouton(page, TEXTES.erreurRelancer)).toBeVisible();
});

test('identical statement moved into another multiline-header block asks to re-run instead of jumping there', async ({
  page,
}) => {
  const avant = 'if (\n    capteur_actif\n):\n    print(mesure)\nif (\n    debug\n):\n    pass\n';
  const apres = 'if (\n    capteur_actif\n):\n    pass\nif (\n    debug\n):\n    print(mesure)\n';
  await ouvrir(page, {}, { 'main.py': avant });
  await tracer(page, ['"<stdin>", line 4, in <module>'], "NameError: name 'mesure' isn't defined");
  await essayer(page);
  await expect(voir(page, 'main.py', 4)).toBeVisible();

  await remplir(page, apres);
  await expect(voir(page, 'main.py', 4)).toHaveCount(0);
  await expect(voir(page, 'main.py', 8)).toHaveCount(0);
  await expect(ligneRouge(page)).toHaveCount(0);
  await expect(encart(page)).toContainText(TEXTES.erreurFichierModifie('main.py'));
  await expect(bouton(page, TEXTES.erreurRelancer)).toBeVisible();
});

test('headers differing only by spaces inside string literals are not confused', async ({
  page,
}) => {
  const avant = 'if etat == "a  b":\n    print(mesure)\nif etat == "a b":\n    pass\n';
  const apres = 'if etat == "a  b":\n    pass\nif etat == "a b":\n    print(mesure)\n';
  await ouvrir(page, {}, { 'main.py': avant });
  await tracer(page, ['"<stdin>", line 2, in <module>'], "NameError: name 'mesure' isn't defined");
  await essayer(page);
  await expect(voir(page, 'main.py', 2)).toBeVisible();

  await remplir(page, apres);
  await expect(voir(page, 'main.py', 2)).toHaveCount(0);
  await expect(voir(page, 'main.py', 4)).toHaveCount(0);
  await expect(ligneRouge(page)).toHaveCount(0);
  await expect(encart(page)).toContainText(TEXTES.erreurFichierModifie('main.py'));
  await expect(bouton(page, TEXTES.erreurRelancer)).toBeVisible();
});

test('detailed syntax explanation uses the executed revision even after editing the file', async ({
  page,
}) => {
  let liberer;
  const attente = new Promise((resolve) => (liberer = resolve));
  await page.route('**/simulateur/micropython.wasm', async (route) => {
    await attente;
    await route.continue();
  });
  await ouvrir(page, {}, { 'main.py': PARENTHESE });
  await tracer(page, ...SYNTAXE);
  await essayer(page);
  await expect(voir(page, 'main.py', 3)).toBeVisible();
  // Edit before the checker finishes: insert a comment at line 1.
  await remplir(page, `# commentaire\n${PARENTHESE}`);
  liberer();
  // The checker still explains the unclosed parenthesis from the executed revision,
  // and shifts its link from executed line 2 to current line 3.
  await expect(encart(page)).toContainText(TEXTES.verification.ouvert('('), CHARGEMENT);
  await expect(voir(page, 'main.py', 3)).toBeVisible();
  await voir(page, 'main.py', 3).click();
  await expect(ligneRouge(page)).toHaveText("print('a'");
});

test('another project on screen: no link into its files', async ({ page }) => {
  await ouvrir(page);
  await tracer(page, ...NOM_INCONNU);
  await essayer(page);
  await expect(voir(page, 'main.py', 6)).toBeVisible();
  await bouton(page, TEXTES.nouveau).click();
  await expect(page.getByRole('tab', { name: 'capteurs.py' })).toHaveCount(0);
  await expect(encart(page)).toContainText(TYPE_NOM);
  await expect(encart(page).getByRole('button')).toHaveCount(0);
});

// WCAG contrast of two "rgb(r, g, b)".
function contraste(a, b) {
  const [x, y] = [a, b]
    .map((c) =>
      c
        .match(/\d+/g)
        .slice(0, 3)
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0),
    )
    .sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const LONG = `${'une explication du pilote qui ne finit pas, '.repeat(40)}${'x'.repeat(400)}`;

for (const [width, height] of [
  [1280, 800],
  [1366, 768],
  [1280, 620],
]) {
  for (const [nom, erreur, ligne] of [
    ['syntaxe', 'SyntaxError: invalid syntax', 2],
    ['longue', `MaPanne: ${LONG}`, 4],
  ]) {
    test(`${width}×${height}, ${nom}: the title, the button and the output show`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await ouvrir(page);
      await tracer(page, [`"/ram/capteurs.py", line ${ligne}`], erreur);
      await essayer(page);
      await verifierEnVue(page.locator('.erreur-titre'));
      await verifierEnVue(voir(page, 'capteurs.py', ligne));
      await verifierEnVue(saisie(page));
      const lignes = await sortie(page).evaluate((e) => {
        const { paddingTop, paddingBottom } = getComputedStyle(e);
        return (e.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)) / 20;
      });
      expect(lignes).toBeGreaterThanOrEqual(height < 700 ? 2 : 3);
      // Cut between two lines of the advice, never in one.
      const coupe = await encart(page).evaluate((e) => {
        // The box that scrolls is around it.
        const bas = e.parentElement.getBoundingClientRect().bottom;
        return [...e.querySelectorAll('p')].some((p) => {
          const texte = document.createRange();
          texte.selectNodeContents(p);
          return [...texte.getClientRects()].some((l) => l.top < bas - 3 && l.bottom > bas + 3);
        });
      });
      expect(coupe).toBe(false);
      const dehors = await encart(page).evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(dehors).toBeLessThanOrEqual(0);
      const couleurs = await encart(page).evaluate((e) =>
        [e, ...e.querySelectorAll('p, button')].map((el) => {
          let fond = el;
          while (getComputedStyle(fond).backgroundColor === 'rgba(0, 0, 0, 0)') {
            fond = fond.parentElement;
          }
          return [getComputedStyle(el).color, getComputedStyle(fond).backgroundColor];
        }),
      );
      for (const [texte, fond] of couleurs) {
        expect(contraste(texte, fond)).toBeGreaterThanOrEqual(4.5);
      }
      if (process.env.CAPTURES) {
        await page.screenshot({ path: `${process.env.CAPTURES}/${width}x${height}-${nom}.png` });
      }
    });
  }
}

// The real engine answers: its load takes a while on a loaded machine.
const CHARGEMENT = { timeout: 20_000 };
const SYNTAXE = [['"<stdin>", line 3, in <module>'], 'SyntaxError: invalid syntax'];

test('a syntax error: the console gives the cause, and its button the line before', async ({
  page,
}) => {
  await ouvrir(page, {}, { 'main.py': PARENTHESE });
  await tracer(page, ...SYNTAXE);
  await essayer(page);
  await expect(encart(page)).toContainText(T.syntaxe.titre);
  await expect(encart(page)).toContainText(TEXTES.verification.ouvert('('), CHARGEMENT);
  await expect(encart(page)).not.toContainText(T.syntaxe.conseil);
  await expect(voir(page, 'main.py', 2)).toBeVisible();
  await expect(voir(page, 'main.py', 3)).toHaveCount(0);
  await voir(page, 'main.py', 2).click();
  await expect(ligneRouge(page)).toContainText("print('a'");
});

test('a click before the answer: the red line stays, and moves to the cause', async ({ page }) => {
  let liberer;
  const attente = new Promise((resolve) => (liberer = resolve));
  await page.route('**/simulateur/micropython.wasm', async (route) => {
    await attente;
    await route.continue();
  });
  await ouvrir(page, {}, { 'main.py': PARENTHESE });
  await tracer(page, ...SYNTAXE);
  await essayer(page);
  await voir(page, 'main.py', 3).click();
  await expect(ligneRouge(page)).toHaveText('y = 2');
  liberer();
  await expect(voir(page, 'main.py', 2)).toBeVisible(CHARGEMENT);
  await expect(ligneRouge(page)).toHaveText("print('a'");
});

test('an unknown name: the console gives the missing import', async ({ page }) => {
  await ouvrir(page, {}, { 'main.py': 'x = 1\nsleep(x)\n' });
  await tracer(page, ['"<stdin>", line 2, in <module>'], "NameError: name 'sleep' isn't defined");
  await essayer(page);
  await expect(encart(page)).toContainText(T.nom.titre('sleep'));
  await expect(encart(page)).toContainText(
    TEXTES.verification.nomAide.import('from time import sleep'),
    CHARGEMENT,
  );
  await expect(encart(page)).not.toContainText(T.nom.conseil('sleep'));
  await expect(voir(page, 'main.py', 2)).toBeVisible();
});

// The colour under the pointer of the reader: red, green, blue.
async function couleur(page, x, y) {
  const image = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (base64) => {
    const octets = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const dessin = new OffscreenCanvas(1, 1).getContext('2d');
    dessin.drawImage(await createImageBitmap(new Blob([octets], { type: 'image/png' })), 0, 0);
    return [...dessin.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, image.toString('base64'));
}

test('the selection shows on the line of the cursor, and on the red line', async ({ page }) => {
  await ouvrir(page, {}, { 'main.py': 'if True:\n    a = 1\n    b()\n    c = 1\n' });
  await tracer(page, ['"<stdin>", line 3, in <module>'], "NameError: name 'b' isn't defined");
  await essayer(page);
  await voir(page, 'main.py', 3).click();
  await expect(ligneRouge(page)).toHaveText('    b()');
  // In the spaces at the start of a line, where no letter is drawn.
  const lire = async (n) => {
    const { x, y, height } = await page
      .locator('.cm-line')
      .nth(n - 1)
      .boundingBox();
    return couleur(page, Math.round(x) + 14, Math.round(y + height / 2));
  };
  const code = page.locator('.cm-content');
  await code.press('Control+Home');
  await code.press('ArrowDown');
  const enCours = await lire(2);
  const rouge = await lire(3);
  // From the end of the program up to the start of line 2, where the cursor stays.
  await code.press('Control+End');
  for (let i = 0; i < 3; i += 1) await code.press('Shift+ArrowUp');
  await expect(page.locator('.cm-activeLine')).toHaveText('    a = 1');
  const bleu = ([r, , b]) => b - r;
  const [ligne2, ligne3, ligne4] = [await lire(2), await lire(3), await lire(4)];
  expect(bleu(ligne4)).toBeGreaterThan(10);
  // Each one as much bluer than without the selection, but for the tint over it.
  expect(bleu(ligne2) - bleu(enCours)).toBeGreaterThan(10);
  expect(bleu(ligne3) - bleu(rouge)).toBeGreaterThan(10);
});

test('an unknown name after a dot: the console gives the close one', async ({ page }) => {
  await ouvrir(page, {}, { 'main.py': 'from steami import Led\nled = Led()\nled.onn(1)\n' });
  const erreur = "AttributeError: 'Led' object has no attribute 'onn'";
  await tracer(page, ['"<stdin>", line 3, in <module>'], erreur);
  await essayer(page);
  await expect(encart(page)).toContainText(T.attribut.titre('onn'));
  await expect(encart(page)).toContainText(TEXTES.verification.nomAide.proche('on'), CHARGEMENT);
  await expect(voir(page, 'main.py', 3)).toBeVisible();
});
