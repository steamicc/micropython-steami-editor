// What the browsers do differently, asked in the same way to each of them.
import { expect } from '@playwright/test';

const nomDe = (context) => context.browser().browserType().name();

// The clipboard. Chromium asks for a permission, that the others do not know.
export async function permettreCopie(context) {
  if (nomDe(context) !== 'chromium') return;
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
}

// What a student would paste: only Chromium lets a page read the clipboard.
export async function texteColle(context) {
  const page = await context.newPage();
  await page.setContent('<textarea></textarea>');
  const champ = page.locator('textarea');
  await champ.press('ControlOrMeta+v');
  await expect(champ).not.toHaveValue('');
  const texte = await champ.inputValue();
  await page.close();
  return texte;
}

// The name of a download. WebKit for Linux, the one of Playwright, writes "_" for a
// space; Safari keeps it.
export function verifierNom(telechargement, nom) {
  const webkit = nomDe(telechargement.page().context()) === 'webkit';
  expect(telechargement.suggestedFilename()).toBe(webkit ? nom.replaceAll(' ', '_') : nom);
}

// Closes a tab as a student does. Playwright's WebKit never closes one with
// runBeforeUnload.
export const fermerOnglet = (page) =>
  page.close({ runBeforeUnload: nomDe(page.context()) !== 'webkit' });

// Like toBeInViewport({ ratio: 0.99 }), from the boxes of the layout: WebKit rounds
// the boxes that clip in its IntersectionObserver, and counts up to half a pixel of a
// whole button as hidden.
export async function verifierEnVue(cible, { message, souple = false } = {}) {
  const part = () =>
    cible.evaluate((e) => {
      const { left, top, right, bottom, width, height } = e.getBoundingClientRect();
      if (!width || !height || !e.checkVisibility()) return 0;
      const vue = { left, top, right, bottom };
      const couper = (b) => {
        vue.left = Math.max(vue.left, b.left);
        vue.top = Math.max(vue.top, b.top);
        vue.right = Math.min(vue.right, b.right);
        vue.bottom = Math.min(vue.bottom, b.bottom);
      };
      for (let p = e.parentElement; p; p = p.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(p);
        if (overflowX !== 'visible' || overflowY !== 'visible') couper(p.getBoundingClientRect());
      }
      couper({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
      const aire = Math.max(0, vue.right - vue.left) * Math.max(0, vue.bottom - vue.top);
      return aire / (width * height);
    });
  const verifier = souple ? expect.soft : expect;
  await verifier
    .poll(part, { message: message ?? `${cible} in view` })
    .toBeGreaterThanOrEqual(0.99);
}

// The help on the code is in: the list answers to what is typed. The place of its
// bubbles comes a little before, and a letter typed in between shows nothing.
export const attendreAide = (page) =>
  expect(page.locator('.cm-content')).toHaveAttribute('aria-autocomplete', 'list');

// The answer for an address is given to the page in the middle of the next "input"
// event, before React hears of that event. Call before page.goto.
export async function repondrePendantSaisie(page, finAdresse) {
  await page.addInitScript((fin) => {
    const demander = window.fetch;
    const saisie = new Promise((resolve) => {
      window.addEventListener('input', resolve, { capture: true, once: true });
    });
    window.fetch = async (adresse, options) => {
      const reponse = await demander(adresse, options);
      if (String(adresse).endsWith(fin)) {
        await reponse.clone().text();
        await saisie;
      }
      return reponse;
    };
  }, finAdresse);
}

// The whole text of the file shown. fill() selects everything, then writes; CodeMirror, told
// of the focus 10 ms later, may put its own cursor back in between: the text is then added to
// the old one.
export async function remplir(page, texte) {
  await expect(async () => {
    await page.locator('.cm-content').fill(texte);
    expect((await page.locator('.cm-line').allTextContents()).join('\n')).toBe(texte);
  }).toPass({ timeout: 10_000 });
}

// What React holds for a field: the value it rendered last. Enter and the blur validate
// that one, not the one the page shows.
const valeurReact = (champ) =>
  champ.evaluate((e) => {
    const cle = Object.keys(e).find((k) => k.startsWith('__reactProps'));
    return cle ? e[cle].value : e.value;
  });

// Writes in a field of the page (a name). fill() selects the field, then inserts the
// text in a second step; WebKit, on a loaded machine, sometimes shows the text while
// React was never told (no onChange): Enter then gives the old name, and the next
// render puts it back on the screen. Written again until React has it.
export async function saisir(champ, texte) {
  await expect(async () => {
    await champ.fill(texte);
    await expect.poll(() => valeurReact(champ), { timeout: 1000 }).toBe(texte);
  }).toPass({ timeout: 10_000 });
}
