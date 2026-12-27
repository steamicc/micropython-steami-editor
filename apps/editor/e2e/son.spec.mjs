// The sound of the buzzer in the simulator, with the real engine. Nothing reaches the
// loudspeakers of the machine that runs them (ouvrir()): what is checked is what the page asks of
// Web Audio.
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { remplir, verifierEnVue } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);
const CHARGEMENT = { timeout: 45_000 };

// CAPTURES_SON=<folder>: writes there the pictures of the button.
const CAPTURES = process.env.CAPTURES_SON;
const capturer = (page, nom) => CAPTURES && page.screenshot({ path: `${CAPTURES}/${nom}.png` });

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const activer = (page) => bouton(page, TEXTES.simulateurActiverSon);
const couper = (page) => bouton(page, TEXTES.simulateurCouperSon);
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });

// window.sons: the contexts, and what is asked of them: { hz } or { volume }, at a time t, asked
// at the time vers (s).
async function ouvrir(page, programme, { largeur = 1440, hauteur = 900 } = {}) {
  await page.addInitScript(() => {
    const sons = { contextes: [], demandes: [] };
    globalThis.sons = sons;
    const Vrai = globalThis.AudioContext;
    globalThis.AudioContext = class extends Vrai {
      constructor(...args) {
        super(...args);
        // Between the page and the loudspeakers: silence, whatever the browser.
        this.silence = super.createGain();
        this.silence.gain.value = 0;
        this.silence.connect(super.destination);
        sons.contextes.push(this);
      }
      get destination() {
        return this.silence;
      }
    };
    // Firefox has no audio device here (playwright.config.mjs), and its context would never run:
    // that of the test does, on the clock of the page.
    if (navigator.userAgent.includes('Firefox')) {
      globalThis.AudioContext = class extends globalThis.AudioContext {
        debut = performance.now();
        ferme = false;
        get state() {
          return this.ferme ? 'closed' : 'running';
        }
        get currentTime() {
          return (performance.now() - this.debut) / 1000;
        }
        async close() {
          this.ferme = true;
        }
      };
    }
    const { setValueAtTime, setTargetAtTime } = AudioParam.prototype;
    const noter = (demande) =>
      sons.demandes.push({ ...demande, vers: sons.contextes.at(-1).currentTime });
    AudioParam.prototype.setValueAtTime = function (hz, t) {
      noter({ hz, t });
      return setValueAtTime.call(this, hz, t);
    };
    AudioParam.prototype.setTargetAtTime = function (volume, t, pente) {
      noter({ volume, t });
      return setTargetAtTime.call(this, volume, t, pente);
    };
  });
  await page.setViewportSize({ width: largeur, height: hauteur });
  await page.goto('/');
  await remplir(page, programme);
}
const contextes = (page) => page.evaluate(() => globalThis.sons.contextes.map((c) => c.state));
const demandes = (page) => page.evaluate(() => globalThis.sons.demandes);
const frequences = async (page) =>
  (await demandes(page)).filter((d) => d.hz !== undefined).map((d) => d.hz);
const dernierVolume = async (page) =>
  (await demandes(page)).findLast((d) => d.volume !== undefined)?.volume;
const essayer = (page) => bouton(page, TEXTES.essayer).click();
const arreter = (page) => bouton(page, TEXTES.arreter).click();

const LONGUE = `from time import sleep_ms
from steami import tone
tone(440)
print('joue')
while True:
    sleep_ms(20)
`;

test('muted at the opening: the console names the button, whose click makes the sound heard', async ({
  page,
}) => {
  await ouvrir(page, LONGUE);
  await expect(activer(page)).toBeVisible();
  await expect(couper(page)).toHaveCount(0);
  await essayer(page);
  await expect(sortie(page)).toContainText('joue', CHARGEMENT);
  await expect(sortie(page)).toContainText(TEXTES.simulateurSonCoupe);
  expect(TEXTES.simulateurSonCoupe).toContain(`«\u00a0${TEXTES.simulateurActiverSon}\u00a0»`);
  // Whatever the width, a quotation mark stays with its word.
  for (const largeur of [1440, 1400, 1360, 1320, 1280, 1240, 1200]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    const lignes = await sortie(page).evaluate(
      (e, bouts) => {
        const textes = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let noeud; (noeud = textes.nextNode());) {
          const debuts = bouts.map((bout) => noeud.data.indexOf(bout));
          if (debuts.some((i) => i < 0)) continue;
          return debuts.map((debut, i) => {
            const zone = document.createRange();
            zone.setStart(noeud, debut);
            zone.setEnd(noeud, debut + bouts[i].length);
            return new Set([...zone.getClientRects()].map((r) => r.top)).size;
          });
        }
        return null;
      },
      ['«\u00a0Activer', 'son\u00a0»'],
    );
    expect(lignes, `${largeur} px`).toEqual([1, 1]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await contextes(page)).toEqual([]);
  await capturer(page, 'coupe-1440');

  // During the note.
  await activer(page).click();
  await expect(couper(page)).toBeFocused();
  await expect.poll(() => frequences(page)).toEqual([440]);
  await expect.poll(() => contextes(page)).toEqual(['running']);
  expect(await dernierVolume(page)).toBeGreaterThan(0);
  // The tests themselves are silent.
  expect(
    await page.evaluate(() => globalThis.sons.contextes.map((c) => c.destination.gain.value)),
  ).toEqual([0]);
  await capturer(page, 'actif-1440');

  await couper(page).click();
  await expect.poll(() => contextes(page)).toEqual(['closed']);
  expect(await dernierVolume(page)).toBe(0);

  // The choice stays for the next run, which says nothing, not after a reload.
  await activer(page).click();
  await expect.poll(() => dernierVolume(page)).toBeGreaterThan(0);
  await arreter(page);
  await expect.poll(() => dernierVolume(page)).toBe(0);
  await essayer(page);
  await expect(sortie(page)).toContainText('joue', CHARGEMENT);
  await expect(sortie(page)).not.toContainText(TEXTES.simulateurSonCoupe);
  await expect(couper(page)).toBeVisible();
  await expect.poll(() => dernierVolume(page)).toBeGreaterThan(0);
  await page.reload();
  await expect(activer(page)).toBeVisible();
  expect(await contextes(page)).toEqual([]);
});

test('a melody of short notes keeps its rhythm; the end of the program is silent', async ({
  page,
}, testInfo) => {
  await ouvrir(
    page,
    `from time import sleep_ms, ticks_ms, ticks_add, ticks_diff
from steami import tone
sleep_ms(200)
t = ticks_ms()
for i in range(20):
    sleep_ms(max(0, ticks_diff(ticks_add(t, 50 * i), ticks_ms())))
    tone(400 + 10 * i, 30)
sleep_ms(50)
tone(800)
print('fini')
`,
  );
  await activer(page).click();
  await essayer(page);
  await expect(sortie(page)).toContainText('fini', CHARGEMENT);
  await expect.poll(async () => (await frequences(page)).at(-1)).toBe(800);
  await expect.poll(() => dernierVolume(page)).toBe(0);
  const toutes = await demandes(page);
  const notes = toutes.filter((d) => d.hz !== undefined);
  // The delay left when the page asks for a note, in ms.
  const marges = notes.map(({ t, vers }) => Math.round(1000 * (t - vers)));
  testInfo.annotations.push({ type: 'marges', description: marges.join(' ') });
  if (CAPTURES) console.log('marges', testInfo.titlePath[0], marges.join(' '));
  // A machine that stops the page for more than the delay of the sound (50 ms) loses the notes
  // that end during the pause (son.mjs), and none else: the next one, which starts 20 ms after
  // that end, then has less than that left.
  const attendues = [...Array.from({ length: 20 }, (_, i) => 400 + 10 * i), 800];
  const jouees = notes.map((n) => n.hz);
  const perdues = attendues.filter((hz) => !jouees.includes(hz));
  expect(jouees).toEqual(attendues.filter((hz) => !perdues.includes(hz)));
  expect(perdues.length).toBeLessThan(10);
  for (const hz of perdues) {
    const { t, vers } = notes.find((n) => n.hz > hz);
    expect(t - vers, `${hz} Hz lost, without a pause`).toBeLessThan(0.022);
  }
  // Each note has its end, 30 ms later, asked with it; shorter when it came too late.
  notes.slice(0, -1).forEach(({ t, vers }) => {
    if (t - vers < 0.001) return;
    const fin = toutes.find((d) => d.volume === 0 && d.t > t);
    expect(Math.abs(fin.t - t - 0.03)).toBeLessThan(0.002);
  });
});

test('a last note that has an end is heard up to it, after the program', async ({ page }) => {
  await ouvrir(page, 'from steami import tone\ntone(440, 500)\n');
  await activer(page).click();
  await essayer(page);
  await expect(page.locator('.messages-simulateur')).toContainText(
    TEXTES.simulateurFins.normale,
    CHARGEMENT,
  );
  await expect.poll(() => frequences(page)).toEqual([440]);
  const toutes = await demandes(page);
  const { t } = toutes.find((d) => d.hz === 440);
  const silences = toutes.filter((d) => d.volume === 0 && d.t > t - 0.04);
  expect(silences).toHaveLength(1);
  // Shorter when the page, busy with the start, read it late: its end does not move.
  expect(silences[0].t - t).toBeGreaterThan(0.25);
  expect(silences[0].t - t).toBeLessThan(0.502);
});

for (const [largeur, hauteur] of [
  [1000, 800],
  [700, 900],
  [481, 800],
  [416, 800],
  [400, 800],
  [390, 800],
  [360, 800],
  [320, 568],
]) {
  test(`${largeur} px: the button is next to the tabs, over none of them`, async ({ page }) => {
    await ouvrir(page, LONGUE, { largeur, hauteur });
    await verifierEnVue(activer(page));
    const son = await activer(page).boundingBox();
    // The last tab, whose text may be wider than its box.
    const onglet = await page
      .getByRole('tab')
      .filter({ hasText: TEXTES.ongletAnalyseur })
      .evaluate((e) => {
        const texte = document.createRange();
        texte.selectNodeContents(e);
        const { right, bottom } = texte.getBoundingClientRect();
        return { right, bottom };
      });
    expect(son.x >= onglet.right || son.y >= onglet.bottom).toBe(true);
    if (largeur >= 390) expect(son.y).toBeLessThan(onglet.bottom);
    await verifierEnVue(bouton(page, TEXTES.panneauBasAgrandir));
    await capturer(page, `coupe-${largeur}`);
    await activer(page).click();
    await expect(couper(page)).toBeVisible();
    await capturer(page, `actif-${largeur}`);
  });
}

test('while presenting, the button stays in the title of the simulator', async ({ page }) => {
  await ouvrir(page, LONGUE);
  await bouton(page, TEXTES.presentation).click();
  await verifierEnVue(activer(page));
  await capturer(page, 'presentation-coupe');
  await activer(page).click();
  await verifierEnVue(couper(page));
  await capturer(page, 'presentation-actif');
});
